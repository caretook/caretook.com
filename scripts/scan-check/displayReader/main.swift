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
    /// left): the phone's text reader is good at print, and a printed mark says which number is which.
    static func words(_ picture: CGImage) -> [[String: Any]] {
        let text = VNRecognizeTextRequest()
        text.recognitionLevel = .accurate
        text.recognitionLanguages = ["en-US"]
        text.usesLanguageCorrection = false
        guard (try? VNImageRequestHandler(cgImage: picture, orientation: .up).perform([text])) != nil else { return [] }
        return (text.results ?? []).compactMap { line in
            guard let said = line.topCandidates(1).first else { return nil }
            let box = line.boundingBox
            // Vision counts up from the picture's foot.
            return ["text": said.string, "left": box.minX, "top": 1 - box.maxY, "wide": box.width, "high": box.height]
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
            let text = VNRecognizeTextRequest()
            text.recognitionLevel = .accurate
            text.recognitionLanguages = ["en-US"]
            text.usesLanguageCorrection = false
            do {
                try VNImageRequestHandler(cgImage: drawn, orientation: .up).perform([text])
            } catch {
                return ["failed": "read"]
            }
            let rows = (text.results ?? [])
                .compactMap { line in line.topCandidates(1).first.map { (line.boundingBox.midY, $0.string) } }
                .sorted { $0.0 > $1.0 }
                .map(\.1)
            return ["rows": rows]
        default:
            return ["failed": "way"]
        }
    }
}

func say(_ value: [String: Any]) {
    guard let data = try? JSONSerialization.data(withJSONObject: value, options: [.sortedKeys]) else { return }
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
        say(["file": name, "ways": ways, "words": MacWays.words(sized.picture)])
    }
default:
    FileHandle.standardError.write(Data("usage: display-reader read <photo>...\n".utf8))
    exit(2)
}
