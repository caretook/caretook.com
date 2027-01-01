#if LABEL_CHECK
import CoreGraphics
import CoreImage
import Foundation
import Vision

/// A measure for the label check's own build, in no other: reads ONE still of a device's screen several ways, so
/// the ways can be counted against each other (routes/dev/scan-check/displayTry.ts). Everything is in memory: no
/// picture is written, and nothing is logged.
enum DisplayArms {
    /// The ways a crop is read.
    static let names = ["still", "raw", "thickDark", "thickLight"]
    private static let context = CIContext()
    /// The picture is drawn no smaller than this high (the reader skips rows under 1/32 of the picture's height),
    /// and no larger than this on its longer side: a camera's whole still took each way seconds.
    private static let leastHeight: CGFloat = 700
    private static let mostSide: CGFloat = 1600

    /// An upright photo drawn once at a size the reader is quick with. Nil when it can't be drawn.
    static func sized(_ photo: CIImage) -> (picture: CGImage, photo: CGSize)? {
        var plain = photo.transformed(
            by: CGAffineTransform(translationX: -photo.extent.minX, y: -photo.extent.minY))
        let size = plain.extent.size
        guard size.width >= 16, size.height >= 16 else { return nil }
        let resize = min(max(1, leastHeight / size.height), mostSide / max(size.width, size.height))
        if abs(resize - 1) > 0.01 {
            plain = plain.applyingFilter(
                "CILanczosScaleTransform", parameters: [kCIInputScaleKey: resize, kCIInputAspectRatioKey: 1])
            plain = plain.transformed(
                by: CGAffineTransform(translationX: -plain.extent.minX, y: -plain.extent.minY))
        }
        guard let drawn = context.createCGImage(plain, from: plain.extent) else { return nil }
        return (drawn, size)
    }

    /// One way's rows of a sized picture, top to bottom, each with its place (shares of the picture, from its top
    /// left), or `failed` with the kind.
    static func read(_ picture: CGImage, way: String) -> [String: Any] {
        let plain = CIImage(cgImage: picture)
        let image: CGImage
        switch way {
        case "still", "raw":
            image = picture
        case "thickDark", "thickLight":
            // A segment digit's strokes don't touch: grown until they do. Dark strokes, or light ones.
            let gray = plain.applyingFilter(
                "CIColorControls", parameters: [kCIInputSaturationKey: 0, kCIInputContrastKey: 1.5])
            let grown = gray.applyingFilter(
                way == "thickDark" ? "CIMorphologyMinimum" : "CIMorphologyMaximum",
                parameters: [kCIInputRadiusKey: max(2, plain.extent.height / 90)])
            guard let drawn = context.createCGImage(grown, from: plain.extent) else { return ["failed": "draw"] }
            image = drawn
        default:
            return ["failed": "way"]
        }
        do {
            let found = try rows(of: image, corrected: way == "still")
            return ["rows": found.map(\.text), "places": found.map(\.place)]
        } catch {
            return ["failed": "read"]
        }
    }

    static func rows(of image: CGImage, corrected: Bool) throws -> [(text: String, place: [String: Double])] {
        let text = VNRecognizeTextRequest()
        text.recognitionLevel = .accurate
        text.recognitionLanguages = ["en-US"]
        text.usesLanguageCorrection = corrected
        try VNImageRequestHandler(cgImage: image, orientation: .up).perform([text])
        return (text.results ?? [])
            .compactMap { line in line.topCandidates(1).first.map { (line.boundingBox, $0.string) } }
            // Vision counts up from the picture's foot.
            .sorted { $0.0.midY > $1.0.midY }
            .map { box, text in
                let place: [String: Double] = [
                    "left": Double(box.minX), "top": 1 - Double(box.maxY), "wide": Double(box.width),
                    "high": Double(box.height)
                ]
                return (text: text, place: place)
            }
    }
}
#endif
