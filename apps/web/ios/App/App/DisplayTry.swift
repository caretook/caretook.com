#if LABEL_CHECK
import Capacitor
import CoreImage
import ImageIO
import UIKit

/// A measure for the label check's own build, in no other: opens the phone's ordinary camera screen for ONE photo
/// of a device's screen, which the person may move and scale before they use it; keeps it in memory, and reads it
/// one way at a time as the page asks (DisplayArms.swift), for the page to show and the person to judge
/// (routes/dev/scan-check/displayTryScreen.tsx). A photo the person counts is kept in the app's own support
/// folder (not its cache, which the phone may empty; out of its backups), as it was read and whole, for the
/// Mac to fetch and read again (the user's word, 2026-12-24: kept on their Mac to review again, never committed);
/// any other is dropped when the page says so or the next one is taken. It never logs, and a failure answers its
/// kind only.
@objc(DisplayTry)
class DisplayTry: CAPPlugin, CAPBridgedPlugin, UIImagePickerControllerDelegate, UINavigationControllerDelegate {
    let identifier = "DisplayTry"
    let jsName = "DisplayTry"
    let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "take", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "read", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "keep", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "guard", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "drop", returnType: CAPPluginReturnPromise)
    ]

    /// One reading at a time, never on the main thread: the page stays alive while a way is read.
    private let work = DispatchQueue(label: "display-try", qos: .userInitiated)
    /// The last photo, sized. Touched on `work` only.
    private var held: CGImage?
    /// The same photo as the person used it, and the whole photo it was cut from, as JPEGs, until they are kept
    /// or dropped. Touched on `work` only.
    private var used: Data?
    private var original: Data?
    /// The page's call while the camera screen is up. Touched on the main thread only.
    private var waiting: CAPPluginCall?

    /// Opens the camera screen (a phone with no camera, a simulator: its photo library). Answers `ok` with who
    /// gave the photo and its size, or `failed`: `cancelled` when the person closed it.
    @objc func take(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            guard self.waiting == nil else { return call.resolve(["failed": "busy"]) }
            let source: UIImagePickerController.SourceType =
                UIImagePickerController.isSourceTypeAvailable(.camera) ? .camera : .photoLibrary
            guard UIImagePickerController.isSourceTypeAvailable(source), let screen = self.bridge?.viewController
            else { return call.resolve(["failed": "noCamera"]) }
            let picker = UIImagePickerController()
            picker.sourceType = source
            // The person moves and scales the photo until the device's screen fills it.
            picker.allowsEditing = true
            picker.delegate = self
            self.waiting = call
            screen.present(picker, animated: true)
        }
    }

    func imagePickerController(
        _ picker: UIImagePickerController, didFinishPickingMediaWithInfo info: [UIImagePickerController.InfoKey: Any]
    ) {
        let by = picker.sourceType == .camera ? "phone" : "library"
        let photo = (info[.editedImage] ?? info[.originalImage]) as? UIImage
        picker.dismiss(animated: true)
        guard let call = waiting else { return }
        waiting = nil
        guard let photo, let whole = photo.cgImage.map({ CIImage(cgImage: $0) }) ?? photo.ciImage else {
            return call.resolve(["failed": "noPixels"])
        }
        let way = Self.way(of: photo.imageOrientation)
        let used = photo.jpegData(compressionQuality: 0.9)
        let original = (info[.originalImage] as? UIImage)?.jpegData(compressionQuality: 0.9)
        work.async {
            self.held = nil
            self.used = nil
            self.original = nil
            guard let sized = DisplayArms.sized(whole.oriented(way)) else {
                return call.resolve(["failed": "draw"])
            }
            self.held = sized.picture
            self.used = used
            self.original = original
            call.resolve([
                "ok": true, "by": by, "photo": ["width": sized.photo.width, "height": sized.photo.height]
            ])
        }
    }

    func imagePickerControllerDidCancel(_ picker: UIImagePickerController) {
        picker.dismiss(animated: true)
        waiting?.resolve(["failed": "cancelled"])
        waiting = nil
    }

    /// `way`: one of DisplayArms.names. Answers `rows`, or `failed`.
    @objc func read(_ call: CAPPluginCall) {
        let way = call.getString("way") ?? ""
        work.async {
            guard let picture = self.held else { return call.resolve(["failed": "dropped"]) }
            call.resolve(DisplayArms.read(picture, way: way))
        }
    }

    /// The folder kept photos wait in for the Mac, inside the app's support folder, made if need be and kept out
    /// of the phone's backups: asked for, then READ BACK, since a photo of someone's reading must not leave the
    /// phone that way. Nil when the name is no plain folder's or the phone doesn't confirm it. The page names
    /// the folder (displayTryNames.ts), so its name has one home.
    private static func guarded(_ name: String) -> URL? {
        guard name.range(of: "^[a-z-]+(/[a-z-]+)*$", options: .regularExpression) != nil,
            let support = try? FileManager.default.url(
                for: .applicationSupportDirectory, in: .userDomainMask, appropriateFor: nil, create: true)
        else { return nil }
        var folder = support.appendingPathComponent(name, isDirectory: true)
        var kept = URLResourceValues()
        kept.isExcludedFromBackup = true
        do {
            try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
            try folder.setResourceValues(kept)
            // A fresh URL: the one just set may answer from its own memory.
            let again = URL(fileURLWithPath: folder.path, isDirectory: true)
            let now = try again.resourceValues(forKeys: [.isExcludedFromBackupKey])
            return now.isExcludedFromBackup == true ? folder : nil
        } catch {
            return nil
        }
    }

    /// Whether the photos' folder is kept out of the phone's backups, set and read back: `excluded`.
    @objc func `guard`(_ call: CAPPluginCall) {
        let name = call.getString("folder") ?? ""
        work.async { call.resolve(["excluded": Self.guarded(name) != nil]) }
    }

    /// Keeps the photo under `id` (the page's, a UUID) in `folder`: as it was read, the whole photo it was cut
    /// from, and the page's `note` with whether the whole one was kept. Answers `ok`, or `failed`: `backup` when
    /// the phone didn't confirm the folder stays out of its backups, and then nothing is written.
    @objc func keep(_ call: CAPPluginCall) {
        let id = call.getString("id") ?? ""
        let name = call.getString("folder") ?? ""
        var note = call.getObject("note") ?? [:]
        work.async {
            guard id.range(of: "^[0-9a-f-]{36}$", options: .regularExpression) != nil else {
                return call.resolve(["failed": "name"])
            }
            guard let data = self.used else { return call.resolve(["failed": "none"]) }
            guard let folder = Self.guarded(name) else { return call.resolve(["failed": "backup"]) }
            do {
                try data.write(to: folder.appendingPathComponent("\(id).jpg"), options: [.atomic])
                var whole = false
                if let original = self.original {
                    whole = (try? original.write(
                        to: folder.appendingPathComponent("\(id).original.jpg"), options: [.atomic])) != nil
                }
                note["original"] = whole
                let said = try JSONSerialization.data(withJSONObject: note)
                try said.write(to: folder.appendingPathComponent("\(id).json"), options: [.atomic])
                call.resolve(["ok": true, "original": whole])
            } catch {
                call.resolve(["failed": "write"])
            }
        }
    }

    /// Forgets the photo.
    @objc func drop(_ call: CAPPluginCall) {
        work.async {
            self.held = nil
            self.used = nil
            self.original = nil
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
#endif
