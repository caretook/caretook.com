// The Mac's reader of display photos (scripts/scan-check/readDisplays.mjs builds and runs it; never part of an
// app). It is compiled together with the label check's own DisplayArms.swift, so the four ways the phone reads
// a photo are the same code here, and adds ways the phone doesn't have yet: a new way is tried on the photos
// already kept, with no new sitting.
//
//   display-reader read <photo>...            one JSON line a photo: {"file", "ways": {<way>: {"rows"} | {"failed"}}}
//
// It prints what it read to its caller alone, and writes nothing. A reader of segment digits by their shape was
// tried here and did not reach the bar on real photos (it is at commit 64875dedc, with its drawn displays).

import CoreGraphics
import CoreImage
import Foundation
import Vision

// MARK: - The ways only the Mac has

enum MacWays {
    static let names = ["contrast", "twoTone"]
    private static let context = CIContext()

    /// The printed words on and round the glass, each with where it stands (shares of the picture, from its top
    /// left): the phone's text reader is good at print, and a printed mark says which number is which. Nil when
    /// the read failed: no words read is another thing than none there.
    static func words(_ picture: CGImage) -> [[String: Any]]? {
        guard let found = try? DisplayArms.rows(of: picture, corrected: false) else { return nil }
        return found.map { row in
            var word: [String: Any] = row.place
            word["text"] = row.text
            return word
        }
    }

    static func read(_ picture: CGImage, way: String) -> [String: Any] {
        switch way {
        case "contrast", "twoTone":
            let plain = CIImage(cgImage: picture)
            let gray = plain.applyingFilter(
                "CIColorControls", parameters: [kCIInputSaturationKey: 0, kCIInputContrastKey: 3])
            // Two tones: every pixel black or white, by the picture's own cut.
            let made = way == "contrast" ? gray : gray.applyingFilter("CIColorThresholdOtsu")
            guard let drawn = context.createCGImage(made, from: plain.extent) else { return ["failed": "draw"] }
            guard let found = try? DisplayArms.rows(of: drawn, corrected: false) else { return ["failed": "read"] }
            return ["rows": found.map(\.text), "places": found.map(\.place)]
        default:
            return ["failed": "way"]
        }
    }
}

func say(_ value: [String: Any]) {
    // A line that can't be written is still a line: its photo failed, and the caller counts it so.
    let failed = ["file": value["file"] as? String ?? "", "failed": "say"]
    guard
        let data = (try? JSONSerialization.data(withJSONObject: value, options: [.sortedKeys]))
            ?? (try? JSONSerialization.data(withJSONObject: failed, options: [.sortedKeys]))
    else { return }
    FileHandle.standardOutput.write(data)
    FileHandle.standardOutput.write(Data("\n".utf8))
}

let arguments = Array(CommandLine.arguments.dropFirst())
switch arguments.first {
case "read":
    for path in arguments.dropFirst() {
        let name = URL(fileURLWithPath: path).lastPathComponent
        // Upright, as the phone's own reading turns it.
        guard let photo = CIImage(contentsOf: URL(fileURLWithPath: path), options: [.applyOrientationProperty: true]),
            let sized = DisplayArms.sized(photo)
        else {
            say(["file": name, "failed": "draw"])
            continue
        }
        var ways: [String: Any] = [:]
        for way in DisplayArms.names { ways[way] = DisplayArms.read(sized.picture, way: way) }
        for way in MacWays.names { ways[way] = MacWays.read(sized.picture, way: way) }
        let words: Any = MacWays.words(sized.picture) ?? ["failed": "read"]
        say(["file": name, "ways": ways, "words": words])
    }
default:
    FileHandle.standardError.write(Data("usage: display-reader read <photo>...\n".utf8))
    exit(2)
}
