#if LABEL_CHECK
import CoreGraphics
import CoreImage
import Foundation
import ImageIO
import Vision

/// A measure for the label check's own build, in no other: reads ONE still of a device's screen several ways, so
/// the ways can be counted against each other (routes/dev/scan-check/displayTry.ts). Everything is in memory: no
/// picture is written, and nothing is logged.
enum DisplayArms {
    /// The ways a crop is read, in the order they are shown.
    static let names = ["still", "raw", "thickDark", "thickLight"]
    private static let context = CIContext()
    /// How much more than the box is kept, a side: the photo and the view may not line up to the point.
    private static let margin: CGFloat = 0.1
    /// A crop smaller than this is drawn larger: the reader skips rows under 1/32 of the picture's height.
    private static let leastHeight: CGFloat = 700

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

    /// Each way's rows, top to bottom, or `failed` with the kind.
    static func read(
        _ image: CGImage, _ way: CGImagePropertyOrientation, box: CGRect, view: CGSize
    ) -> [String: Any] {
        var whole = CIImage(cgImage: image).oriented(way)
        whole = whole.transformed(by: CGAffineTransform(translationX: -whole.extent.minX, y: -whole.extent.minY))
        let size = whole.extent.size
        let part = crop(of: box, view: view, image: size)
        guard !part.isNull, part.width >= 16, part.height >= 16 else { return ["failed": "crop"] }
        // Core Image counts up from the picture's foot.
        var plain = whole.cropped(
            to: CGRect(x: part.minX, y: size.height - part.maxY, width: part.width, height: part.height))
        plain = plain.transformed(by: CGAffineTransform(translationX: -plain.extent.minX, y: -plain.extent.minY))
        if part.height < leastHeight {
            let larger = leastHeight / part.height
            plain = plain.transformed(by: CGAffineTransform(scaleX: larger, y: larger))
        }
        let gray = plain.applyingFilter(
            "CIColorControls", parameters: [kCIInputSaturationKey: 0, kCIInputContrastKey: 1.5])
        let radius = max(2, plain.extent.height / 90)
        let pictures: [(String, CIImage, Bool)] = [
            ("still", plain, true),
            ("raw", plain, false),
            // A segment digit's strokes don't touch: grown until they do. Dark strokes, then light ones.
            ("thickDark", gray.applyingFilter("CIMorphologyMinimum", parameters: [kCIInputRadiusKey: radius]), false),
            ("thickLight", gray.applyingFilter("CIMorphologyMaximum", parameters: [kCIInputRadiusKey: radius]), false)
        ]
        var arms: [String: Any] = [:]
        for (name, picture, corrected) in pictures {
            guard let drawn = context.createCGImage(picture, from: plain.extent) else {
                arms[name] = ["failed": "draw"]
                continue
            }
            do {
                arms[name] = ["rows": try rows(of: drawn, corrected: corrected)]
            } catch {
                arms[name] = ["failed": "read"]
            }
        }
        return [
            "arms": arms,
            "photo": ["width": size.width, "height": size.height],
            "crop": ["width": part.width, "height": part.height]
        ]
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
