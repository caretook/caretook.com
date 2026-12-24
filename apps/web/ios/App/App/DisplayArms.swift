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
    /// How much more than the box is kept, a side: the photo and the view may not line up to the point.
    private static let margin: CGFloat = 0.1
    /// The crop is drawn no smaller than this high (the reader skips rows under 1/32 of the picture's height), and
    /// no larger than this on its longer side: a camera's whole still took each way seconds.
    private static let leastHeight: CGFloat = 700
    private static let mostSide: CGFloat = 1600

    /// Where `box`, given in the points of a view of `view` size, falls in a photo of `image` size that fills that
    /// view from its middle; a margin wider, and no further than the photo.
    static func crop(of box: CGRect, view: CGSize, image: CGSize) -> CGRect {
        guard view.width > 0, view.height > 0, image.width > 0, image.height > 0 else { return .null }
        let scale = max(view.width / image.width, view.height / image.height)
        let left = (image.width * scale - view.width) / 2
        let top = (image.height * scale - view.height) / 2
        let at = CGRect(
            x: (box.minX + left) / scale, y: (box.minY + top) / scale,
            width: box.width / scale, height: box.height / scale)
        return at.insetBy(dx: -at.width * margin, dy: -at.height * margin)
            .intersection(CGRect(origin: .zero, size: image))
    }

    /// The framed part of an upright photo, drawn once at a size the reader is quick with. Nil when the frame
    /// falls outside the photo.
    static func framed(_ photo: CIImage, box: CGRect, view: CGSize) -> (picture: CGImage, photo: CGSize, crop: CGSize)? {
        let whole = photo.transformed(
            by: CGAffineTransform(translationX: -photo.extent.minX, y: -photo.extent.minY))
        let size = whole.extent.size
        let part = crop(of: box, view: view, image: size)
        guard !part.isNull, part.width >= 16, part.height >= 16 else { return nil }
        // Core Image counts up from the picture's foot.
        var plain = whole.cropped(
            to: CGRect(x: part.minX, y: size.height - part.maxY, width: part.width, height: part.height))
        plain = plain.transformed(by: CGAffineTransform(translationX: -plain.extent.minX, y: -plain.extent.minY))
        let resize = min(max(1, leastHeight / part.height), mostSide / max(part.width, part.height))
        if abs(resize - 1) > 0.01 {
            plain = plain.applyingFilter(
                "CILanczosScaleTransform", parameters: [kCIInputScaleKey: resize, kCIInputAspectRatioKey: 1])
            plain = plain.transformed(
                by: CGAffineTransform(translationX: -plain.extent.minX, y: -plain.extent.minY))
        }
        guard let drawn = context.createCGImage(plain, from: plain.extent) else { return nil }
        return (drawn, size, part.size)
    }

    /// One way's rows of a framed picture, top to bottom, or `failed` with the kind.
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
            return ["rows": try rows(of: image, corrected: way == "still")]
        } catch {
            return ["failed": "read"]
        }
    }

    private static func rows(of image: CGImage, corrected: Bool) throws -> [String] {
        let text = VNRecognizeTextRequest()
        text.recognitionLevel = .accurate
        text.recognitionLanguages = ["en-US"]
        text.usesLanguageCorrection = corrected
        try VNImageRequestHandler(cgImage: image, orientation: .up).perform([text])
        return (text.results ?? [])
            .compactMap { line in line.topCandidates(1).first.map { (line.boundingBox.midY, $0.string) } }
            // Vision counts up from the picture's foot.
            .sorted { $0.0 > $1.0 }
            .map(\.1)
    }
}
#endif
