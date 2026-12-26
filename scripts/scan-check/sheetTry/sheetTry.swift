// A try, on the Mac only (B-3813): can a photo of one of OUR printed sheets, filled in by hand, be placed by its
// own printed grid, so that the app says where the ink is and counts the ticks, and only the ink is read?
// Nothing here ships. It reads one photo (a private file, never committed) and writes, into a folder beside it:
// a picture of what it found (lines, cells, boxes), a cut of every place that holds writing (`cuts/`, each with
// the note the label check asks the phone's model by), and
// `result.json` (the grid, which cells hold ink, each dose's mark, and the Mac's own text reader's words for
// each inked cell). It prints counts only.
//
//   swiftc -O scripts/scan-check/sheetTry/sheetTry.swift -o <tmp>/sheetTry
//   <tmp>/sheetTry <photo.jpg> <timeline|weekly|todos|handoff> <out folder>

import CoreGraphics
import Foundation
import ImageIO
import UniformTypeIdentifiers
import Vision

// MARK: The picture, as grey pixels, row 0 at the top

struct Picture {
    let image: CGImage
    let w: Int
    let h: Int
    var grey: [UInt8]
    /// The paper's own brightness near each pixel (a coarse grid of blocks), so a shadow is no ink.
    var paper: [UInt8] = []
    let block = 32

    init?(path: String) {
        guard let source = CGImageSourceCreateWithURL(URL(fileURLWithPath: path) as CFURL, nil) else { return nil }
        let options: [CFString: Any] = [
            kCGImageSourceCreateThumbnailFromImageAlways: true,
            kCGImageSourceCreateThumbnailWithTransform: true,
            kCGImageSourceThumbnailMaxPixelSize: 4032,
        ]
        guard let upright = CGImageSourceCreateThumbnailAtIndex(source, 0, options as CFDictionary) else { return nil }
        image = upright
        w = upright.width
        h = upright.height
        grey = [UInt8](repeating: 0, count: w * h)
        let space = CGColorSpaceCreateDeviceGray()
        guard
            let context = CGContext(
                data: &grey, width: w, height: h, bitsPerComponent: 8, bytesPerRow: w, space: space,
                bitmapInfo: CGImageAlphaInfo.none.rawValue)
        else { return nil }
        context.draw(upright, in: CGRect(x: 0, y: 0, width: w, height: h))
        measurePaper()
    }

    private mutating func measurePaper() {
        let bw = (w + block - 1) / block
        let bh = (h + block - 1) / block
        var coarse = [UInt8](repeating: 255, count: bw * bh)
        for by in 0..<bh {
            for bx in 0..<bw {
                var counts = [Int](repeating: 0, count: 256)
                var total = 0
                for y in stride(from: by * block, to: min(h, (by + 1) * block), by: 2) {
                    for x in stride(from: bx * block, to: min(w, (bx + 1) * block), by: 2) {
                        counts[Int(grey[y * w + x])] += 1
                        total += 1
                    }
                }
                // The 80th percentile: paper, unless the block is mostly ink.
                var seen = 0
                var level = 255
                for value in 0..<256 {
                    seen += counts[value]
                    if seen * 10 >= total * 8 {
                        level = value
                        break
                    }
                }
                coarse[by * bw + bx] = UInt8(level)
            }
        }
        // Each block takes the brightest of itself and its neighbours: a block full of ink borrows its paper.
        var spread = coarse
        for by in 0..<bh {
            for bx in 0..<bw {
                var best: UInt8 = 0
                for dy in -1...1 {
                    for dx in -1...1 {
                        let (yy, xx) = (by + dy, bx + dx)
                        if yy >= 0, yy < bh, xx >= 0, xx < bw { best = max(best, coarse[yy * bw + xx]) }
                    }
                }
                spread[by * bw + bx] = best
            }
        }
        paper = [UInt8](repeating: 255, count: w * h)
        for y in 0..<h {
            for x in 0..<w { paper[y * w + x] = spread[(y / block) * bw + x / block] }
        }
    }

    /// Whether the pixel is darker than `part` of the paper around it.
    @inline(__always) func dark(_ x: Int, _ y: Int, _ part: Double) -> Bool {
        guard x >= 0, y >= 0, x < w, y < h else { return false }
        let at = y * w + x
        return Double(grey[at]) < Double(paper[at]) * part
    }

    func count(_ rect: CGRect, _ part: Double) -> Int {
        var found = 0
        let (x0, x1) = (max(0, Int(rect.minX)), min(w, Int(rect.maxX)))
        let (y0, y1) = (max(0, Int(rect.minY)), min(h, Int(rect.maxY)))
        guard x1 > x0, y1 > y0 else { return 0 }
        for y in y0..<y1 {
            for x in x0..<x1 where dark(x, y, part) { found += 1 }
        }
        return found
    }
}

// MARK: The printed lines

/// A straight line fitted to a printed rule: for a row's line `at(x)` is its y; for a column's, `at(y)` its x.
struct Rule {
    var slope: Double
    var start: Double
    var from: Double
    var to: Double
    func at(_ along: Double) -> Double { start + slope * along }
    var middle: Double { at((from + to) / 2) }
}

/// The rules running across (`across: true`, rows' lines) or down the page: found strip by strip as thin runs of
/// darkish pixels, chained from strip to strip, and fitted. `faint`: how much darker than paper a rule's pixel is.
func rules(_ picture: Picture, across: Bool, faint: Double, strip: Int = 48, least: Double) -> [Rule] {
    let long = across ? picture.w : picture.h
    let short = across ? picture.h : picture.w
    let strips = long / strip
    var chains: [[(Double, Double)]] = []
    var open: [Int] = []
    for s in 0..<strips {
        let a0 = s * strip
        var hits = [Bool](repeating: false, count: short)
        for b in 0..<short {
            var found = 0
            for a in a0..<(a0 + strip) where across ? picture.dark(a, b, faint) : picture.dark(b, a, faint) {
                found += 1
            }
            hits[b] = found * 10 >= strip * 7
        }
        // Thin runs only: a rule is a few pixels thick, a blot or a shadow's edge is not.
        var centres: [Double] = []
        var b = 0
        while b < short {
            if hits[b] {
                var end = b
                while end + 1 < short, hits[end + 1] { end += 1 }
                if end - b < 9 { centres.append(Double(b + end) / 2) }
                b = end + 1
            } else {
                b += 1
            }
        }
        let along = Double(a0) + Double(strip) / 2
        var next: [Int] = []
        for centre in centres {
            var joined = false
            for index in open {
                guard let last = chains[index].last else { continue }
                if along - last.0 <= Double(strip) * 2.5, abs(centre - last.1) <= 5 {
                    chains[index].append((along, centre))
                    next.append(index)
                    joined = true
                    break
                }
            }
            if !joined {
                chains.append([(along, centre)])
                next.append(chains.count - 1)
            }
        }
        // A chain may miss a strip (handwriting over the rule): it stays open for two more.
        for index in open where !next.contains(index) {
            if let last = chains[index].last, along - last.0 <= Double(strip) * 2 { next.append(index) }
        }
        open = next
    }
    func fit(_ points: [(Double, Double)]) -> Rule {
        let n = Double(points.count)
        let (sx, sy) = (points.reduce(0) { $0 + $1.0 }, points.reduce(0) { $0 + $1.1 })
        let (sxx, sxy) = (points.reduce(0) { $0 + $1.0 * $1.0 }, points.reduce(0) { $0 + $1.0 * $1.1 })
        let bottom = n * sxx - sx * sx
        let slope = bottom == 0 ? 0 : (n * sxy - sx * sy) / bottom
        let half = Double(strip) / 2
        return Rule(slope: slope, start: (sy - slope * sx) / n, from: points[0].0 - half, to: points[points.count - 1].0 + half)
    }
    // Pieces of one rule (broken by a heading's row, or by ink) are joined when they lie on one line.
    let pieces = chains.filter { $0.count >= 3 }
    var groups: [[(Double, Double)]] = []
    let mid = Double(long) / 2
    for piece in pieces.sorted(by: { $0.count > $1.count }) {
        let line = fit(piece)
        var joined = false
        for index in groups.indices {
            let other = fit(groups[index])
            if abs(other.at(mid) - line.at(mid)) < 7, abs(other.at(piece[0].0) - piece[0].1) < 7 {
                groups[index].append(contentsOf: piece)
                groups[index].sort { $0.0 < $1.0 }
                joined = true
                break
            }
        }
        if !joined { groups.append(piece) }
    }
    return
        groups
        .filter { Double($0.count * strip) >= least }
        // A printed rule runs unbroken: short rules in a row of cells (a line to write on) only line up.
        .filter { Double($0.count * strip) >= (($0[$0.count - 1].0 - $0[0].0) + Double(strip)) * (across ? 0.9 : 0.75) }
        .map(fit)
        .sorted { $0.middle < $1.middle }
}

// MARK: Cells

struct Cell {
    let row: Int
    let column: Int
    let rect: CGRect
}

/// The cells between the rules: each a box (the page lies near enough flat for a box inside its four rules).
func cells(rows: [Rule], columns: [Rule]) -> [Cell] {
    var found: [Cell] = []
    guard rows.count > 1, columns.count > 1 else { return found }
    for r in 0..<(rows.count - 1) {
        for c in 0..<(columns.count - 1) {
            // Where the rules cross, by two rounds of each at the other.
            func cross(_ row: Rule, _ column: Rule) -> CGPoint {
                var (x, y) = (column.middle, row.middle)
                for _ in 0..<3 {
                    y = row.at(x)
                    x = column.at(y)
                }
                return CGPoint(x: x, y: y)
            }
            let (a, b) = (cross(rows[r], columns[c]), cross(rows[r], columns[c + 1]))
            let (d, e) = (cross(rows[r + 1], columns[c]), cross(rows[r + 1], columns[c + 1]))
            let left = max(a.x, d.x)
            let right = min(b.x, e.x)
            let top = max(a.y, b.y)
            let bottom = min(d.y, e.y)
            // A cell lies where its rules down the page really run: not above the table, under a heading's rule.
            let reaches = [columns[c], columns[c + 1]].allSatisfy { $0.from <= top + 24 && $0.to >= bottom - 24 }
            if right - left > 12, bottom - top > 12, reaches {
                found.append(Cell(row: r, column: c, rect: CGRect(x: left, y: top, width: right - left, height: bottom - top)))
            }
        }
    }
    return found
}

// MARK: The Mac's own text reader, for one cut

func read(_ image: CGImage, _ rect: CGRect, grow: Int = 3) -> [String] {
    guard let cut = image.cropping(to: rect.integral) else { return [] }
    // A small cut is drawn larger: the reader wants letters some pixels high.
    let (w, h) = (cut.width * grow, cut.height * grow)
    guard
        let context = CGContext(
            data: nil, width: w, height: h, bitsPerComponent: 8, bytesPerRow: 0, space: CGColorSpaceCreateDeviceRGB(),
            bitmapInfo: CGImageAlphaInfo.noneSkipLast.rawValue)
    else { return [] }
    context.interpolationQuality = .high
    context.draw(cut, in: CGRect(x: 0, y: 0, width: w, height: h))
    guard let large = context.makeImage() else { return [] }
    let request = VNRecognizeTextRequest()
    request.recognitionLevel = .accurate
    request.usesLanguageCorrection = false
    try? VNImageRequestHandler(cgImage: large).perform([request])
    return (request.results ?? []).compactMap { $0.topCandidates(1).first?.string }
}

func save(_ image: CGImage, _ path: String) {
    guard
        let destination = CGImageDestinationCreateWithURL(
            URL(fileURLWithPath: path) as CFURL, UTType.png.identifier as CFString, 1, nil)
    else { return }
    CGImageDestinationAddImage(destination, image, nil)
    CGImageDestinationFinalize(destination)
}

// MARK: The try

let arguments = CommandLine.arguments
guard arguments.count == 4, let picture = Picture(path: arguments[1]) else {
    FileHandle.standardError.write(Data("usage: sheetTry <photo.jpg> <timeline|weekly|todos|handoff> <out folder>\n".utf8))
    exit(2)
}
let sheet = arguments[2]
let out = arguments[3]
try? FileManager.default.createDirectory(atPath: out, withIntermediateDirectories: true)

let columnRules0 = rules(picture, across: false, faint: 0.9, least: Double(picture.h) * 0.08)
let rowRules0 = rules(picture, across: true, faint: 0.9, least: Double(picture.w) * 0.45)
// A rule across the table runs on past each rule down it; a line to write on stops short of its cell's edge,
// however much ink joins it to the next cell's.
let rowRules = rowRules0.filter { row in
    let inner = columnRules0.filter { $0.middle > row.from + 20 && $0.middle < row.to - 20 }
    guard inner.count >= 2 else { return true }
    let through = inner.filter { column in
        let y = row.at(column.middle)
        let x = column.at(y)
        return picture.count(CGRect(x: x + 3, y: y - 3, width: 11, height: 7), 0.9) >= 6
    }
    return through.count * 2 > inner.count
}
// A rule down the page belongs to the table only between the ends of the table's own rules across.
let ends = (rowRules.map { $0.from }.sorted()[rowRules.count / 2], rowRules.map { $0.to }.sorted()[rowRules.count / 2])
var columnRules = columnRules0.filter { $0.middle > (rowRules.map { $0.from }.min() ?? 0) - 30 && $0.middle < ends.1 + 30 }
if let last = columnRules.last, columnRules.count > 2 {
    let pitch = last.middle - columnRules[columnRules.count - 2].middle
    let reach = rowRules.map { $0.to }.sorted()[rowRules.count / 2]
    if reach - last.middle > pitch * 0.6 {
        let edge = min(reach, last.middle + pitch)
        columnRules.append(Rule(slope: last.slope, start: last.start + (edge - last.middle), from: last.from, to: last.to))
    }
}
// And one cut at the left, or whose first rule the photo lost: the rules across begin well before the first rule down.
if let first = columnRules.first, columnRules.count > 2 {
    let pitch = columnRules[1].middle - first.middle
    let begin = rowRules.map { $0.from }.sorted()[rowRules.count / 2]
    if first.middle - begin > pitch * 0.6 {
        columnRules.insert(Rule(slope: first.slope, start: first.start - (first.middle - begin), from: first.from, to: first.to), at: 0)
    }
}
let grid = cells(rows: rowRules, columns: columnRules)
print("\(sheet): \(picture.w) x \(picture.h); rules across \(rowRules.count), down \(columnRules.count); cells \(grid.count)")

var result: [String: Any] = [
    "sheet": sheet, "size": ["width": picture.w, "height": picture.h],
    "rules": ["across": rowRules.map { [$0.at(0), $0.at(Double(picture.w))] }, "down": columnRules.map { [$0.at(0), $0.at(Double(picture.h))] }],
]
var marks: [(CGRect, String)] = []

/// The one plain question a cut is asked with: no example answer, and never what we printed.
let cutQuestion = "What is written by hand in this picture? Answer with only what is written. If you cannot read it, answer with a question mark."
/// And a whole row's, cut with the table's printed heads above it.
let rowQuestion = "This picture is one row of a table, with the table's printed column headings above it. For each column, what is written by hand in the row? Answer one line for each column: the heading, a colon, then only what is written there. Write nothing after the colon for an empty column, and a question mark for writing you cannot read."
var cuts = 0
/// Keeps one cut of ink for the phone's model to read (`cuts/<sheet>-<name>.png`, drawn larger, with its note);
/// with `above`, that part of the photo is set over it (a table's heads over one of its rows).
func keep(_ rect: CGRect, _ name: String, above: CGRect? = nil) {
    guard let cut = picture.image.cropping(to: rect.integral) else { return }
    let head = above.flatMap { picture.image.cropping(to: $0.integral) }
    let wide = max(cut.width, head?.width ?? 0)
    let high = cut.height + (head?.height ?? 0)
    let grow = max(1, min(3, 1600 / max(wide, high)))
    guard
        let context = CGContext(
            data: nil, width: wide * grow, height: high * grow, bitsPerComponent: 8, bytesPerRow: 0,
            space: CGColorSpaceCreateDeviceRGB(), bitmapInfo: CGImageAlphaInfo.noneSkipLast.rawValue)
    else { return }
    context.interpolationQuality = .high
    context.setFillColor(CGColor(gray: 1, alpha: 1))
    context.fill(CGRect(x: 0, y: 0, width: wide * grow, height: high * grow))
    context.draw(cut, in: CGRect(x: 0, y: 0, width: cut.width * grow, height: cut.height * grow))
    if let head {
        context.draw(head, in: CGRect(x: 0, y: cut.height * grow, width: head.width * grow, height: head.height * grow))
    }
    guard let large = context.makeImage() else { return }
    try? FileManager.default.createDirectory(atPath: "\(out)/cuts", withIntermediateDirectories: true)
    save(large, "\(out)/cuts/\(sheet)-\(name).png")
    let note: [String: Any] = ["sheet": head == nil ? "cut" : "row", "whole": true, "ask": head == nil ? cutQuestion : rowQuestion]
    if let data = try? JSONSerialization.data(withJSONObject: note, options: [.sortedKeys]) {
        try? data.write(to: URL(fileURLWithPath: "\(out)/cuts/\(sheet)-\(name).json"))
    }
    cuts += 1
}

/// A cell's inside, a little in from its rules.
func inside(_ rect: CGRect, by inset: CGFloat = 5) -> CGRect { rect.insetBy(dx: inset, dy: inset) }

if sheet == "weekly" {
    // A dose's cell prints three boxes, G S R, top left, each about an eighth of the cell wide, then a short
    // rule for initials. The form is ours, so the boxes are placed by the cell, then settled on the print.
    let inkPart = Double(ProcessInfo.processInfo.environment["INK"] ?? "") ?? 0.8
    let markLeast = Int(ProcessInfo.processInfo.environment["LEAST"] ?? "") ?? 140
    var doses: [[String: Any]] = []
    var found: [(Cell, [CGRect], [Int])] = []
    for cell in grid {
        let width = cell.rect.width
        let size = width * 0.128
        guard cell.rect.height > size * 1.2 else { continue }
        func guess(_ index: Int) -> CGRect {
            CGRect(
                x: cell.rect.minX + width * (0.076 + 0.19 * CGFloat(index)), y: cell.rect.minY + width * 0.067, width: size,
                height: size)
        }
        // The three boxes are settled together, where their printed outlines are darkest and the white between
        // an outline and its letter is whitest: a ring drawn round one box can't pull all three.
        var best = (Int.min, CGFloat(0), CGFloat(0))
        for dy in stride(from: -12, through: 12, by: 1) {
            for dx in stride(from: -14, through: 14, by: 1) {
                var score = 0
                for index in 0..<3 {
                    let box = guess(index).offsetBy(dx: CGFloat(dx), dy: CGFloat(dy))
                    let outer = picture.count(box, 0.7)
                    let ring = picture.count(box.insetBy(dx: 3, dy: 3), 0.7)
                    let core = picture.count(box.insetBy(dx: 8, dy: 8), 0.7)
                    score += (outer - ring) - 2 * (ring - core)
                }
                if score > best.0 { best = (score, CGFloat(dx), CGFloat(dy)) }
            }
        }
        let boxes = (0..<3).map { guess($0).offsetBy(dx: best.1, dy: best.2) }
        // Each of the three must show its printed outline: a third of the band round its edge is dark.
        let bands: [Double] = boxes.map { box in
            let band = picture.count(box.insetBy(dx: -1, dy: -1), 0.8) - picture.count(box.insetBy(dx: 3, dy: 3), 0.8)
            return Double(band) / (Double(size) * 4 * 4)
        }
        if ProcessInfo.processInfo.environment["V"] != nil {
            print("cell", cell.row, cell.column, bands.map { Int($0 * 100) }, Int(best.1), Int(best.2), Int(cell.rect.height))
        }
        // Three printed outlines, even with one of them under a ring; the first column prints names, never boxes.
        let outlined = cell.column > 0 && bands.reduce(0, +) >= 0.85 && (bands.max() ?? 0) >= 0.3
        guard outlined else { continue }
        // Ink: inside the box (a tick, over the letter) and close round it (a ring), not as far as a neighbour.
        let scores: [Int] = boxes.map { box in
            let around = box.insetBy(dx: -size * 0.2, dy: -size * 0.42)
            return picture.count(around, inkPart)
        }
        found.append((cell, boxes, scores))
    }
    // What each letter's box holds with no mark is the sheet's own middle box of that letter: most are unmarked.
    let usual: [Int] = (0..<3).map { index in
        let all = found.map { $0.2[index] }.sorted()
        return all.isEmpty ? 0 : all[all.count / 3]
    }
    for (cell, boxes, raw) in found {
        let width = cell.rect.width
        let size = width * 0.128
        let scores = raw.enumerated().map { $1 - usual[$0] }
        let sorted = scores.sorted()
        let (top, second) = (sorted[2], sorted[1])
        let letters = ["G", "S", "R"]
        var mark = ""
        if top >= markLeast {
            mark = top - second >= max(60, top / 2) ? letters[scores.firstIndex(of: top) ?? 0] : "?"
        }
        // Initials: ink right of the R box, above the printed rule there.
        let last = boxes[2]
        let zone = CGRect(
            x: last.maxX + size * 0.3, y: cell.rect.minY + 3, width: cell.rect.maxX - last.maxX - size * 0.3 - 3,
            height: min(cell.rect.height - 6, size * 1.9))
        let ink = picture.count(zone, 0.72)
        let initials = ink > 260
        let words = initials ? read(picture.image, zone.insetBy(dx: -6, dy: -4)) : []
        if initials { keep(zone.insetBy(dx: -6, dy: -4), "r\(cell.row)-c\(cell.column)-initials") }
        // Initials beside no mark: someone was here, and a faint ring is easily missed. A person is asked.
        if mark.isEmpty, initials { mark = "?" }
        doses.append([
            "row": cell.row, "column": cell.column, "scores": scores, "mark": mark, "initialsInk": ink, "initials": initials,
            "read": words,
        ])
        for (index, box) in boxes.enumerated() {
            marks.append((box, mark == letters[index] ? "pick" : "box"))
        }
        marks.append((zone, initials ? "ink" : "empty"))
    }
    result["doses"] = doses
    let marked = doses.filter { ($0["mark"] as? String ?? "") != "" }
    print("doses with their three boxes: \(doses.count); with a mark: \(marked.count), of them unsure: \(marked.filter { $0["mark"] as? String == "?" }.count); with initials: \(doses.filter { $0["initials"] as? Bool == true }.count)")
} else if sheet == "todos" {
    // A list: a rule under each row, a tick box at its left, and, on a printed row, a box for initials at its right.
    let long = rowRules.map { $0.to - $0.from }.sorted()[rowRules.count / 2]
    let size = long * 0.0285
    /// The printed outline of `wide` by `high` best found in `zone`, and how much of its edge band is dark.
    func outline(_ zone: CGRect, _ wide0: Double, _ high0: Double, inside: Int) -> (CGRect, Double) {
        var best = (Double(-1e9), CGRect.zero)
        // The page leans away from the camera, so a box lower down is drawn larger.
        for scale in [0.9, 1.0, 1.1, 1.2, 1.3] {
            let (wide, high) = (wide0 * scale, high0 * scale)
            for y in stride(from: zone.minY, through: zone.maxY - high, by: 2) {
                for x in stride(from: zone.minX, through: zone.maxX - wide, by: 2) {
                    let box = CGRect(x: x, y: y, width: wide, height: high)
                    let ring = picture.count(box.insetBy(dx: 4, dy: 4), 0.75)
                    let band = picture.count(box, 0.75) - ring
                    let outer = picture.count(box.insetBy(dx: -4, dy: -4), 0.75) - picture.count(box, 0.75)
                    // The darkest edge with white just outside it, and (for a tick box) white just inside.
                    let score = Double(band - outer - inside * (ring - picture.count(box.insetBy(dx: 9, dy: 9), 0.75))) / (wide + high)
                    if score > best.0 { best = (score, box) }
                }
            }
        }
        let box = best.1
        let band = picture.count(box.insetBy(dx: -1, dy: -1), 0.8) - picture.count(box.insetBy(dx: 4, dy: 4), 0.8)
        return (box, Double(band) / ((box.width + box.height) * 2 * 4))
    }
    var rows: [[String: Any]] = []
    var raw: [(Int, CGRect, Double, Bool, CGRect, Int, Int)] = []
    for index in 1..<max(1, rowRules.count) {
        let (above, below) = (rowRules[index - 1], rowRules[index])
        let left = max(above.from, below.from)
        let top = above.at(left + long * 0.1)
        let bottom = below.at(left + long * 0.1)
        guard bottom - top > size * 1.3, bottom - top < size * 4 else { continue }
        let (tick, strength) = outline(CGRect(x: left - size * 2.5, y: top + 2, width: long * 0.13 + size * 2.5, height: bottom - top - 4), size, size, inside: 1)
        guard strength >= 0.3 else { continue }
        let rightTop = above.at(below.to - long * 0.06)
        let rightBottom = below.at(below.to - long * 0.06)
        let (box, boxed) = outline(
            CGRect(x: below.to - long * 0.14, y: rightTop + 2, width: long * 0.15, height: rightBottom - rightTop - 4), size * 2.6,
            size * 1.05, inside: 0)
        // Ink in the tick box and close round it, but not as far as the row's words.
        // A tick, a cross or a scribble: ink inside the box, which we print empty.
        let within = tick.insetBy(dx: tick.width * 0.2, dy: tick.height * 0.2)
        // And a tick drawn beside it: ink close round the box, left of it, above and below, where nothing is printed.
        let round = CGRect(x: tick.minX - tick.width * 0.5, y: tick.minY - tick.height * 0.4, width: tick.width * 1.5, height: tick.height * 1.8)
        let beside = picture.count(round, 0.8) - picture.count(tick.insetBy(dx: -5, dy: -5), 0.8)
        // A printed row's box for initials is a clean outline; initials on an empty row only look a little like one.
        raw.append((index, tick, boxed, boxed >= 0.62, box, picture.count(within, 0.8), beside))
    }
    let usual = raw.map { $0.5 }.sorted()[raw.count / 3]
    let usualBeside = raw.map { $0.6 }.sorted()[raw.count / 3]
    for (index, tick, boxed, printed, box, ink, besideInk) in raw {
        let score = ink - usual
        let beside = besideInk - usualBeside
        let ticked = score >= 40
        // Ink beside the box alone proved no sign on these photos (a shadow's edge counts as much): kept, not used.
        let unsure = !ticked && score >= 15
        let (above, below) = (rowRules[index - 1], rowRules[index])
        let zone = printed ? box.insetBy(dx: box.height * 0.2, dy: box.height * 0.2) : CGRect(x: box.minX - size * 0.5, y: above.at(box.midX) + 4, width: size * 3.6, height: below.at(box.midX) - above.at(box.midX) - 8)
        let initialsInk = picture.count(zone, 0.72)
        // Inside a printed box a little of its own outline is counted too.
        let initials = initialsInk > (printed ? 400 : 120)
        var entry: [String: Any] = [
            "row": index, "printed": printed, "boxed": Int(boxed * 100), "tick": score, "beside": beside, "ticked": ticked, "unsure": unsure, "initialsInk": initialsInk,
            "initials": initials,
        ]
        if initials {
            entry["initialsRead"] = read(picture.image, zone.insetBy(dx: -8, dy: -8))
            keep(zone.insetBy(dx: -8, dy: -8), "r\(index)-initials")
        }
        if !printed {
            // A row we printed empty: ink between the tick box and the initials is a todo someone wrote in.
            let words = CGRect(x: tick.maxX + size * 0.4, y: max(above.at(tick.maxX), above.at(zone.minX)) + 8, width: zone.minX - tick.maxX - size * 0.8, height: min(below.at(tick.maxX), below.at(zone.minX)) - max(above.at(tick.maxX), above.at(zone.minX)) - 16)
            let wordsInk = picture.count(words, 0.72)
            entry["wordsInk"] = wordsInk
            entry["written"] = wordsInk > 300
            if wordsInk > 300 {
                let cut = CGRect(x: words.minX, y: words.minY - size * 0.5, width: words.width, height: words.height + size)
                entry["read"] = read(picture.image, cut, grow: 2)
                keep(cut, "r\(index)-words")
                marks.append((cut, "ink"))
            }
        }
        rows.append(entry)
        marks.append((tick, ticked ? "pick" : unsure ? "ink" : "box"))
        marks.append((zone, initials ? "ink" : "empty"))
    }
    result["rows"] = rows
    let printed = rows.filter { $0["printed"] as? Bool == true }
    print("rows with a tick box: \(rows.count); printed: \(printed.count), ticked \(printed.filter { $0["ticked"] as? Bool == true }.count); written in: \(rows.filter { $0["written"] as? Bool == true }.count)")
} else if sheet == "handoff" {
    // A box of lines to write on. The text reader finds our printed labels; the ink after each is cut out.
    let request = VNRecognizeTextRequest()
    request.recognitionLevel = .accurate
    try? VNImageRequestHandler(cgImage: picture.image).perform([request])
    var labels: [String: CGRect] = [:]
    for seen in request.results ?? [] {
        guard let top = seen.topCandidates(1).first else { continue }
        for word in ["From", "To", "Time", "Shift handoff", "What the next person needs to know"] {
            guard let range = top.string.range(of: word), let found = try? top.boundingBox(for: range) else { continue }
            if labels[word] != nil, word != top.string { continue }
            let b = found.boundingBox
            labels[word] = CGRect(
                x: b.minX * CGFloat(picture.w), y: (1 - b.maxY) * CGFloat(picture.h), width: b.width * CGFloat(picture.w),
                height: b.height * CGFloat(picture.h))
        }
    }
    var fields: [String: Any] = [:]
    let order = ["From", "To", "Time"].filter { labels[$0] != nil }
    let boxRight = rowRules.map { $0.to }.max() ?? Double(picture.w)
    for (index, word) in order.enumerated() {
        guard let label = labels[word] else { continue }
        let next: Double = index + 1 < order.count ? Double(labels[order[index + 1]]?.minX ?? CGFloat(boxRight)) : boxRight
        let end = next - 8
        let zone = CGRect(x: label.maxX + 8, y: label.midY - label.height * 2.2, width: end - label.maxX - 8, height: label.height * 3.2)
        let ink = picture.count(zone, 0.72)
        // The printed line to write on is itself some dark pixels.
        let written = ink > 500
        fields[word] = ["ink": ink, "written": written, "read": written ? read(picture.image, zone, grow: 2) : []]
        if written { keep(zone, word.lowercased()) }
        marks.append((zone, written ? "ink" : "empty"))
    }
    // The lines for notes: the rules under the label, each with what stands on it.
    var notes: [[String: Any]] = []
    if let ask = labels["What the next person needs to know"] {
        let under = rowRules.filter { $0.middle > ask.maxY + 10 }
        // The last rule is the box's own edge; the lines stand one gap apart.
        let lines = under.count > 1 ? Array(under.dropLast()) : under
        let gaps = zip(lines.dropFirst(), lines).map { $0.middle - $1.middle }.sorted()
        let gap = gaps.isEmpty ? Double(ask.height) * 3 : gaps[gaps.count / 2]
        for (index, rule) in lines.enumerated() {
            let y = rule.middle
            // What is cut for reading takes the tails below the line and the tall letters above it.
            let zone = CGRect(x: rule.from + 10, y: y - gap * 1.15, width: rule.to - rule.from - 20, height: gap * 1.5)
            // Ink is looked for just above the line, below where the line above's tails end.
            let inkZone = CGRect(x: zone.minX, y: y - gap * 0.55, width: zone.width, height: gap * 0.55 - 5)
            let ink = picture.count(inkZone, 0.72)
            let written = ink > 600
            notes.append(["line": index, "ink": ink, "written": written, "read": written ? read(picture.image, zone, grow: 2) : []])
            if written { keep(zone, "note-\(index)") }
            marks.append((zone, written ? "ink" : "empty"))
        }
    }
    result["fields"] = fields
    result["notes"] = notes
    print("labels found: \(labels.count) of 5; fields written: \(fields.values.filter { ($0 as? [String: Any])?["written"] as? Bool == true }.count) of \(order.count); note lines: \(notes.count), written \(notes.filter { $0["written"] as? Bool == true }.count)")
} else {
    // A table we print empty: any ink inside a cell under the heads is handwriting.
    var written: [[String: Any]] = []
    // The table's first row is its printed heads.
    let heads = grid.map { $0.row }.min() ?? 0
    for cell in grid where cell.row > heads {
        let ink = picture.count(inside(cell.rect), 0.62)
        // A word or a number is many hundred dark pixels; a line drawn through an unused row is a few dozen.
        let has = ink > 150
        marks.append((inside(cell.rect), has ? "ink" : "empty"))
        var entry: [String: Any] = ["row": cell.row, "column": cell.column, "ink": ink, "written": has]
        if has {
            entry["read"] = read(picture.image, cell.rect.insetBy(dx: -4, dy: -4))
            keep(cell.rect.insetBy(dx: -4, dy: -4), "r\(cell.row)-c\(cell.column)")
        }
        written.append(entry)
    }
    // And each row that holds writing, whole, under the heads: a single cell may be too little to read by.
    func span(_ row: Int) -> CGRect? {
        let all = grid.filter { $0.row == row }.map { $0.rect }
        guard let first = all.first else { return nil }
        return all.dropFirst().reduce(first) { $0.union($1) }.insetBy(dx: -4, dy: -4)
    }
    for row in Set(written.filter { $0["written"] as? Bool == true }.compactMap { $0["row"] as? Int }).sorted() {
        if let one = span(row), let head = span(heads) { keep(one, "row-\(row)", above: head) }
    }
    result["cells"] = written
    print("cells with ink: \(written.filter { $0["written"] as? Bool == true }.count) of \(written.count)")
}

print("cuts kept for the phone: \(cuts)")

// What was found, drawn over the photo.
if let context = CGContext(
    data: nil, width: picture.w, height: picture.h, bitsPerComponent: 8, bytesPerRow: 0, space: CGColorSpaceCreateDeviceRGB(),
    bitmapInfo: CGImageAlphaInfo.noneSkipLast.rawValue)
{
    context.draw(picture.image, in: CGRect(x: 0, y: 0, width: picture.w, height: picture.h))
    let flip = { (y: CGFloat) in CGFloat(picture.h) - y }
    context.setLineWidth(2)
    context.setStrokeColor(CGColor(red: 1, green: 0, blue: 0, alpha: 0.8))
    for rule in rowRules {
        context.move(to: CGPoint(x: rule.from, y: flip(rule.at(rule.from))))
        context.addLine(to: CGPoint(x: rule.to, y: flip(rule.at(rule.to))))
    }
    for rule in columnRules {
        context.move(to: CGPoint(x: rule.at(rule.from), y: flip(rule.from)))
        context.addLine(to: CGPoint(x: rule.at(rule.to), y: flip(rule.to)))
    }
    context.strokePath()
    for (rect, kind) in marks {
        let colour: CGColor =
            kind == "pick"
            ? CGColor(red: 0, green: 0.7, blue: 0, alpha: 1)
            : kind == "ink"
                ? CGColor(red: 0, green: 0.4, blue: 1, alpha: 0.9)
                : kind == "box" ? CGColor(red: 1, green: 0.6, blue: 0, alpha: 0.9) : CGColor(gray: 0.5, alpha: 0.5)
        context.setStrokeColor(colour)
        context.setLineWidth(kind == "pick" ? 4 : 2)
        context.stroke(CGRect(x: rect.minX, y: flip(rect.maxY), width: rect.width, height: rect.height))
    }
    if let drawn = context.makeImage() { save(drawn, "\(out)/found.png") }
}
if let data = try? JSONSerialization.data(withJSONObject: result, options: [.prettyPrinted, .sortedKeys]) {
    try? data.write(to: URL(fileURLWithPath: "\(out)/result.json"))
}
