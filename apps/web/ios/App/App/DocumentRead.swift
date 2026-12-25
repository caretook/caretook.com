#if LABEL_CHECK
import Capacitor
import CoreGraphics
import Foundation
import ImageIO
import Vision

/// A measure for the label check's own build, in no other: Apple's reader of documents (Vision's
/// `RecognizeDocumentsRequest`, iOS 26 and later) reads one picture of a made-up page and answers its tables as
/// cells with their places, and its paragraphs and lines, for the Mac to set beside the plain text reader's
/// answer. The picture comes from the page and lives in memory for the one read. Nothing is written, nothing is
/// sent, and it never logs. It runs on the phone.
@objc(DocumentRead)
class DocumentRead: CAPPlugin, CAPBridgedPlugin {
    let identifier = "DocumentRead"
    let jsName = "DocumentRead"
    let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "here", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "read", returnType: CAPPluginReturnPromise)
    ]

    /// The picture upright (its orientation flag applied), its pixels as they are up to 8192 a side.
    private static func upright(_ data: Data) -> CGImage? {
        guard let source = CGImageSourceCreateWithData(data as CFData, nil) else { return nil }
        let options: [CFString: Any] = [
            kCGImageSourceCreateThumbnailFromImageAlways: true,
            kCGImageSourceCreateThumbnailWithTransform: true,
            kCGImageSourceThumbnailMaxPixelSize: 8192
        ]
        return CGImageSourceCreateThumbnailAtIndex(source, 0, options as CFDictionary)
    }

    /// Whether this phone's system has the reader: `here`.
    @objc func here(_ call: CAPPluginCall) {
        if #available(iOS 26, *) { return call.resolve(["here": true]) }
        call.resolve(["here": false])
    }

    /// Reads the page's `picture` (a JPEG or PNG, base64). Answers `width` and `height` (the pixels read),
    /// `tables`, `paragraphs`, `lines` and `text`, or `failed`: `photo`, `system` (iOS before 26), `failed`.
    @objc func read(_ call: CAPPluginCall) {
        guard let sent = call.getString("picture"), let data = Data(base64Encoded: sent),
            let picture = Self.upright(data)
        else { return call.resolve(["failed": "photo"]) }
        if #available(iOS 26, *) {
            Task.detached(priority: .userInitiated) {
                call.resolve(await DocumentEyes.read(picture))
            }
            return
        }
        call.resolve(["failed": "system"])
    }
}

@available(iOS 26, *)
private enum DocumentEyes {
    /// A place as parts of the picture, from its top left: `[x, y, width, height]`, to four decimals.
    static func box(_ region: NormalizedRegion) -> [Double] {
        let points = region.points
        guard let first = points.first else { return [] }
        var (left, right, low, high) = (first.x, first.x, first.y, first.y)
        for point in points {
            left = min(left, point.x)
            right = max(right, point.x)
            low = min(low, point.y)
            high = max(high, point.y)
        }
        // The reader counts up from the bottom left; a page is read from its top.
        return [left, 1 - high, right - left, high - low].map { (Double($0) * 10000).rounded() / 10000 }
    }

    static func line(_ line: RecognizedTextObservation) -> [String: Any] {
        ["text": line.transcript, "box": box(line.boundingRegion), "confidence": Double(line.confidence)]
    }

    static func read(_ picture: CGImage) async -> [String: Any] {
        do {
            let found = try await RecognizeDocumentsRequest().perform(on: picture, orientation: nil)
            var tables: [[String: Any]] = []
            var paragraphs: [[String: Any]] = []
            var lines: [[String: Any]] = []
            var text: [String] = []
            for one in found {
                let page = one.document
                text.append(page.text.transcript)
                lines += page.text.lines.map(line)
                paragraphs += page.paragraphs.map { ["text": $0.transcript, "box": box($0.boundingRegion)] }
                for table in page.tables {
                    var cells: [[String: Any]] = []
                    for row in table.rows {
                        for cell in row {
                            let words = cell.content.text
                            cells.append([
                                "rows": [cell.rowRange.lowerBound, cell.rowRange.upperBound],
                                "columns": [cell.columnRange.lowerBound, cell.columnRange.upperBound],
                                "text": words.transcript,
                                "box": box(cell.content.boundingRegion),
                                "lines": words.lines.map(line)
                            ])
                        }
                    }
                    tables.append([
                        "box": box(table.boundingRegion), "rows": table.rows.count,
                        "columns": table.columns.count, "cells": cells
                    ])
                }
            }
            return [
                "width": picture.width, "height": picture.height, "documents": found.count,
                "tables": tables, "paragraphs": paragraphs, "lines": lines,
                "text": text.joined(separator: "\n")
            ]
        } catch {
            return ["failed": "failed"]
        }
    }
}
#endif
