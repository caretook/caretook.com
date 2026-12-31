#if LABEL_CHECK
import CoreGraphics
import Foundation
import ImageIO
import Vision

/// What reading a photo of a filled sheet needs of the system: the photo as grey pixels, the codes in it, and the
/// digits in small pictures. The rest is the page's (routes/dev/scan-check/sheet/sheetReader.ts). No Capacitor
/// here, so the Mac compiles this same file (scripts/scan-check/sheetEye/main.swift) and sees what the phone saw.
/// It writes nothing, sends nothing and never logs.
enum SheetEye {
    struct Grey {
        let width: Int
        let height: Int
        let data: Data
    }

    /// The photo the way up its file says, its long side at most `longest`.
    private static func upright(_ jpeg: Data, longest: Int) -> CGImage? {
        guard let source = CGImageSourceCreateWithData(jpeg as CFData, nil) else { return nil }
        let options: [CFString: Any] = [
            kCGImageSourceCreateThumbnailFromImageAlways: true,
            kCGImageSourceCreateThumbnailWithTransform: true,
            kCGImageSourceThumbnailMaxPixelSize: longest
        ]
        return CGImageSourceCreateThumbnailAtIndex(source, 0, options as CFDictionary)
    }

    private static func longSide(_ jpeg: Data) -> Int? {
        guard let source = CGImageSourceCreateWithData(jpeg as CFData, nil),
            let facts = CGImageSourceCopyPropertiesAtIndex(source, 0, nil) as? [CFString: Any],
            let width = facts[kCGImagePropertyPixelWidth] as? Int,
            let height = facts[kCGImagePropertyPixelHeight] as? Int
        else { return nil }
        return max(width, height)
    }

    static func picture(_ jpeg: Data, longest: Int = 3000) -> Grey? {
        guard let long = longSide(jpeg), let image = upright(jpeg, longest: min(long, longest)) else { return nil }
        let (width, height) = (image.width, image.height)
        var pixels = [UInt8](repeating: 255, count: width * height)
        let drawn = pixels.withUnsafeMutableBytes { bytes -> Bool in
            guard
                let context = CGContext(
                    data: bytes.baseAddress, width: width, height: height, bitsPerComponent: 8, bytesPerRow: width,
                    space: CGColorSpaceCreateDeviceGray(), bitmapInfo: CGImageAlphaInfo.none.rawValue)
            else { return false }
            context.draw(image, in: CGRect(x: 0, y: 0, width: width, height: height))
            return true
        }
        return drawn ? Grey(width: width, height: height, data: Data(pixels)) : nil
    }

    /// Every QR code in the whole photo, its corners in `grey`'s pixels, in order round it. Nil when the look failed.
    static func codes(_ jpeg: Data, in grey: Grey) -> [[String: Any]]? {
        guard let long = longSide(jpeg), let image = upright(jpeg, longest: long) else { return nil }
        let request = VNDetectBarcodesRequest()
        request.symbologies = [.qr]
        guard (try? VNImageRequestHandler(cgImage: image, options: [:]).perform([request])) != nil else { return nil }
        let (wide, high) = (Double(grey.width), Double(grey.height))
        var found: [[String: Any]] = []
        for code in request.results ?? [] {
            guard let text = code.payloadStringValue else { continue }
            let places: [CGPoint] = [code.topLeft, code.topRight, code.bottomRight, code.bottomLeft]
            let corners = places.map { (place: CGPoint) -> [String: Double] in
                ["x": Double(place.x) * wide, "y": (1 - Double(place.y)) * high]
            }
            found.append(["text": text, "corners": corners])
        }
        return found
    }

    /// What stands in one small picture: its words from the left, each `turned` when the reader took it to stand
    /// on its head. The reader places a word, not each of its letters. Nil when the read failed.
    static func digits(_ picture: Grey) -> [[String: Any]]? {
        guard picture.width > 0, picture.height > 0, picture.data.count == picture.width * picture.height,
            let provider = CGDataProvider(data: picture.data as CFData),
            let image = CGImage(
                width: picture.width, height: picture.height, bitsPerComponent: 8, bitsPerPixel: 8,
                bytesPerRow: picture.width, space: CGColorSpaceCreateDeviceGray(),
                bitmapInfo: CGBitmapInfo(rawValue: CGImageAlphaInfo.none.rawValue), provider: provider, decode: nil,
                shouldInterpolate: false, intent: .defaultIntent)
        else { return nil }
        let request = VNRecognizeTextRequest()
        request.recognitionLevel = .accurate
        request.usesLanguageCorrection = false
        guard (try? VNImageRequestHandler(cgImage: image, options: [:]).perform([request])) != nil else { return nil }
        return (request.results ?? [])
            .sorted { $0.boundingBox.minX < $1.boundingBox.minX }
            .compactMap { found in
                guard let text = found.topCandidates(1).first?.string else { return nil }
                return ["text": text, "turned": found.topLeft.x > found.topRight.x]
            }
    }
}
#endif
