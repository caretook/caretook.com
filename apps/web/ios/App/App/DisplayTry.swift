#if LABEL_CHECK
import AVFoundation
import Capacitor
import CoreImage
import ImageIO
import UIKit
import VisionKit

/// A measure for the label check's own build, in no other: takes ONE still from the camera that is already
/// scanning, keeps the part the page framed in memory, and reads it one way at a time as the page asks
/// (DisplayArms.swift), for the page to show and the person to judge (routes/dev/scan-check/displayTryScreen.tsx).
/// The still is never written, and is dropped when the page says so or the next one is taken. It never logs, and a
/// failure answers its kind only.
@objc(DisplayTry)
class DisplayTry: CAPPlugin, CAPBridgedPlugin {
    let identifier = "DisplayTry"
    let jsName = "DisplayTry"
    let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "snap", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "read", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "drop", returnType: CAPPluginReturnPromise)
    ]

    /// One reading at a time, never on the main thread: the page stays alive while a way is read.
    private let work = DispatchQueue(label: "display-try", qos: .userInitiated)
    /// The framed part of the last still. Touched on `work` only.
    private var held: CGImage?

    /// `box`: the frame the person put the screen in, in the page's points. Answers `ok` with the sizes, or `failed`.
    @objc func snap(_ call: CAPPluginCall) {
        let asked = call.getObject("box") ?? [:]
        func side(_ name: String) -> CGFloat { CGFloat((asked[name] as? NSNumber)?.doubleValue ?? 0) }
        let box = CGRect(x: side("x"), y: side("y"), width: side("width"), height: side("height"))
        Task { @MainActor in
            guard #available(iOS 17, *) else { return call.resolve(["failed": "unsupported"]) }
            guard let host = self.bridge?.viewController?.parent as? CaptureHostController,
                let scanner = host.scanner, let page = host.web.webView
            else { return call.resolve(["failed": "noCamera"]) }
            let framed = scanner.view.convert(box, from: page)
            let view = scanner.view.bounds.size
            var photo: UIImage?
            var why = "photo"
            // Twice: a camera that is focusing or changing lens may refuse the first.
            for attempt in 0..<2 where photo == nil {
                if attempt > 0 { try? await Task.sleep(for: .milliseconds(400)) }
                guard host.scanner === scanner else { return call.resolve(["failed": "stopped"]) }
                do {
                    photo = try await scanner.capturePhoto()
                } catch {
                    // The error's domain and number, never its words.
                    let known = error as NSError
                    why = "photo \(known.domain) \(known.code)"
                }
            }
            var by = "scanner"
            if photo == nil {
                // The scanner's own still failed twice: the scanner is let go and a camera session of our own
                // takes one. The person sees no picture for that second.
                host.removeScanner()
                let own = await OwnStill().take()
                photo = own.data.flatMap { UIImage(data: $0) }
                by = "own"
                if photo == nil { why += "; \(own.why)" }
            }
            guard let photo else { return call.resolve(["failed": why]) }
            let way = Self.way(of: photo.imageOrientation)
            guard let whole = photo.cgImage.map({ CIImage(cgImage: $0) }) ?? photo.ciImage else {
                return call.resolve(["failed": "noPixels"])
            }
            self.work.async {
                self.held = nil
                guard let cut = DisplayArms.framed(whole.oriented(way), box: framed, view: view) else {
                    return call.resolve(["failed": "crop"])
                }
                self.held = cut.picture
                call.resolve([
                    "ok": true,
                    "by": by,
                    "photo": ["width": cut.photo.width, "height": cut.photo.height],
                    "crop": ["width": cut.crop.width, "height": cut.crop.height]
                ])
            }
        }
    }

    /// `way`: one of DisplayArms.names. Answers `rows`, or `failed`.
    @objc func read(_ call: CAPPluginCall) {
        let way = call.getString("way") ?? ""
        work.async {
            guard let picture = self.held else { return call.resolve(["failed": "dropped"]) }
            call.resolve(DisplayArms.read(picture, way: way))
        }
    }

    /// Forgets the still.
    @objc func drop(_ call: CAPPluginCall) {
        work.async {
            self.held = nil
            call.resolve()
        }
    }

    private static func way(of orientation: UIImage.Orientation) -> CGImagePropertyOrientation {
        switch orientation {
        case .up: return .up
        case .down: return .down
        case .left: return .left
        case .right: return .right
        case .upMirrored: return .upMirrored
        case .downMirrored: return .downMirrored
        case .leftMirrored: return .leftMirrored
        case .rightMirrored: return .rightMirrored
        @unknown default: return .up
        }
    }
}

/// One still from a camera session of our own, for when the scanner's fails: the back camera as the scanner shows
/// it (a phone with several lenses at its ordinary one, free to go close), held in memory and answered as data.
@available(iOS 17, *)
@MainActor
private final class OwnStill: NSObject, AVCapturePhotoCaptureDelegate {
    private let session = AVCaptureSession()
    private let output = AVCapturePhotoOutput()
    private var done: CheckedContinuation<Data?, Never>?

    func take() async -> (data: Data?, why: String) {
        let kinds: [AVCaptureDevice.DeviceType] = [.builtInTripleCamera, .builtInDualWideCamera, .builtInWideAngleCamera]
        let found = AVCaptureDevice.DiscoverySession(deviceTypes: kinds, mediaType: .video, position: .back).devices
        guard let camera = kinds.lazy.compactMap({ kind in found.first { $0.deviceType == kind } }).first,
            let input = try? AVCaptureDeviceInput(device: camera)
        else { return (nil, "own noCamera") }
        session.beginConfiguration()
        session.sessionPreset = .photo
        guard session.canAddInput(input), session.canAddOutput(output) else {
            session.commitConfiguration()
            return (nil, "own setup")
        }
        session.addInput(input)
        session.addOutput(output)
        session.commitConfiguration()
        // Several lenses as one camera start at the widest: the ordinary lens is where it first switches.
        if let ordinary = camera.virtualDeviceSwitchOverVideoZoomFactors.first, (try? camera.lockForConfiguration()) != nil {
            camera.videoZoomFactor = CGFloat(truncating: ordinary)
            camera.unlockForConfiguration()
        }
        let session = self.session
        await withCheckedContinuation { (started: CheckedContinuation<Void, Never>) in
            DispatchQueue.global(qos: .userInitiated).async {
                session.startRunning()
                started.resume()
            }
        }
        defer { DispatchQueue.global(qos: .utility).async { session.stopRunning() } }
        guard session.isRunning else { return (nil, "own notRunning") }
        // Focus and light settle.
        try? await Task.sleep(for: .milliseconds(900))
        let data = await withCheckedContinuation { (taken: CheckedContinuation<Data?, Never>) in
            done = taken
            output.capturePhoto(with: AVCapturePhotoSettings(), delegate: self)
            // A camera that never answers must not hold the page.
            DispatchQueue.main.asyncAfter(deadline: .now() + 5) { [weak self] in
                MainActor.assumeIsolated { self?.finish(nil) }
            }
        }
        return (data, data == nil ? "own capture" : "")
    }

    private func finish(_ data: Data?) {
        done?.resume(returning: data)
        done = nil
    }

    nonisolated func photoOutput(
        _ output: AVCapturePhotoOutput, didFinishProcessingPhoto photo: AVCapturePhoto, error: Error?
    ) {
        let data = error == nil ? photo.fileDataRepresentation() : nil
        DispatchQueue.main.async { MainActor.assumeIsolated { self.finish(data) } }
    }
}
#endif
