#if LABEL_CHECK
import Capacitor
import CryptoKit
import UIKit

/// The label check's own build, in no other: takes one photo of a filled Timeline sheet with the phone's ordinary
/// camera screen, hands the page its grey picture and codes, reads digits in the pictures the page cuts from it,
/// and keeps the photo with the page's note of what was read (routes/dev/scan-check/sheet/). A sheet holds real
/// health details, so a photo is kept only in a folder of the app's own support folder that the phone confirms
/// stays out of its backups (DisplayTry.guarded), until the Mac has it whole. Nothing is sent, and it never logs:
/// a failure answers its kind only.
@objc(SheetScan)
class SheetScan: CAPPlugin, CAPBridgedPlugin, UIImagePickerControllerDelegate, UINavigationControllerDelegate {
    let identifier = "SheetScan"
    let jsName = "SheetScan"
    let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "take", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "digits", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "keep", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "drop", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "kept", returnType: CAPPluginReturnPromise)
    ]

    /// One thing at a time, never on the main thread.
    private let work = DispatchQueue(label: "sheet-scan", qos: .userInitiated)
    /// The last photo, the very bytes that were read and are kept, until the next photo or `drop`. On `work` only.
    private var held: Data?
    private var size: (width: Int, height: Int) = (0, 0)
    /// The page's call while the camera screen is up. On the main thread only.
    private var waiting: CAPPluginCall?

    /// Opens the camera screen (a phone with no camera, a simulator: its photo library). Answers `grey` (base64)
    /// with its `width` and `height`, `codes`, and the phone's `model` and `system`; or `failed`: `cancelled` when
    /// the person closed it.
    @objc func take(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            guard self.waiting == nil else { return call.resolve(["failed": "busy"]) }
            let source: UIImagePickerController.SourceType =
                UIImagePickerController.isSourceTypeAvailable(.camera) ? .camera : .photoLibrary
            guard UIImagePickerController.isSourceTypeAvailable(source), let screen = self.bridge?.viewController
            else { return call.resolve(["failed": "noCamera"]) }
            let picker = UIImagePickerController()
            picker.sourceType = source
            picker.delegate = self
            self.waiting = call
            screen.present(picker, animated: true)
        }
    }

    func imagePickerController(
        _ picker: UIImagePickerController, didFinishPickingMediaWithInfo info: [UIImagePickerController.InfoKey: Any]
    ) {
        let photo = info[.originalImage] as? UIImage
        picker.dismiss(animated: true)
        guard let call = waiting else { return }
        waiting = nil
        let system = UIDevice.current.systemVersion
        work.async {
            // The photo before it stays held until this one is good: its scan may still be on the screen.
            // What is kept is what is read: the photo is a JPEG from here on, and nothing looks at the camera's own.
            guard let photo, let jpeg = photo.jpegData(compressionQuality: 0.95) else {
                return call.resolve(["failed": "noPixels"])
            }
            guard let grey = SheetEye.picture(jpeg), let codes = SheetEye.codes(jpeg, in: grey) else {
                return call.resolve(["failed": "draw"])
            }
            self.held = jpeg
            self.size = (Int(photo.size.width * photo.scale), Int(photo.size.height * photo.scale))
            call.resolve([
                "ok": true, "width": grey.width, "height": grey.height, "grey": grey.data.base64EncodedString(),
                "codes": codes, "model": Self.model(), "system": system
            ])
        }
    }

    func imagePickerControllerDidCancel(_ picker: UIImagePickerController) {
        picker.dismiss(animated: true)
        waiting?.resolve(["failed": "cancelled"])
        waiting = nil
    }

    /// `pictures`: each a grey picture (`width`, `height`, `data` in base64). Answers `words`, a list a picture, in
    /// the same order, or `failed`.
    @objc func digits(_ call: CAPPluginCall) {
        let asked = (call.getArray("pictures") ?? []).compactMap { $0 as? [String: Any] }
        work.async {
            var words: [[[String: Any]]] = []
            for one in asked {
                guard let width = one["width"] as? Int, let height = one["height"] as? Int,
                    let data = (one["data"] as? String).flatMap({ Data(base64Encoded: $0) }),
                    let found = SheetEye.digits(SheetEye.Grey(width: width, height: height, data: data))
                else { return call.resolve(["failed": "read"]) }
                words.append(found)
            }
            call.resolve(["words": words])
        }
    }

    /// Keeps the photo under `id` (the page's, a UUID) in `folder`, then the page's `note` with the photo's size and
    /// checksum, by which the Mac knows it has it whole. Answers `ok`, or `failed`: `backup` when the phone didn't
    /// confirm the folder stays out of its backups, and then nothing is written.
    @objc func keep(_ call: CAPPluginCall) {
        let id = call.getString("id") ?? ""
        let name = call.getString("folder") ?? ""
        var note = call.getObject("note") ?? [:]
        work.async {
            guard Self.isId(id) else { return call.resolve(["failed": "name"]) }
            guard let photo = self.held else { return call.resolve(["failed": "none"]) }
            guard let folder = DisplayTry.guarded(name) else { return call.resolve(["failed": "backup"]) }
            let sum = SHA256.hash(data: photo).map { String(format: "%02x", $0) }.joined()
            note["photo"] = [
                "width": self.size.width, "height": self.size.height, "bytes": photo.count, "sha256": sum
            ] as JSObject
            do {
                let said = try JSONSerialization.data(withJSONObject: note)
                try photo.write(to: folder.appendingPathComponent("\(id).jpg"), options: [.atomic])
                try said.write(to: folder.appendingPathComponent("\(id).json"), options: [.atomic])
                call.resolve(["ok": true])
            } catch {
                // A photo without its note is of no use, and nobody would know it is there.
                try? FileManager.default.removeItem(at: folder.appendingPathComponent("\(id).jpg"))
                call.resolve(["failed": "write"])
            }
        }
    }

    /// Forgets the photo in memory.
    @objc func drop(_ call: CAPPluginCall) {
        work.async {
            self.held = nil
            call.resolve()
        }
    }

    /// How many scans are in `folder`: `count`, once those the Mac's `list` names are deleted, and then the list.
    /// `failed` when the folder or the list can't be read: never taken for none.
    @objc func kept(_ call: CAPPluginCall) {
        let name = call.getString("folder") ?? ""
        let list = call.getString("list") ?? ""
        work.async {
            guard let folder = DisplayTry.guarded(name) else { return call.resolve(["failed": "folder"]) }
            let files = FileManager.default
            do {
                var here = try files.contentsOfDirectory(atPath: folder.path)
                if here.contains(list) {
                    let told = folder.appendingPathComponent(list)
                    let said = try JSONSerialization.jsonObject(with: Data(contentsOf: told))
                    guard let ids = said as? [String] else { return call.resolve(["failed": "list"]) }
                    for id in ids where Self.isId(id) {
                        for file in ["\(id).jpg", "\(id).json"] where here.contains(file) {
                            try files.removeItem(at: folder.appendingPathComponent(file))
                        }
                    }
                    try files.removeItem(at: told)
                    here = try files.contentsOfDirectory(atPath: folder.path)
                }
                // Left by an app closed between the two writes: never said to be saved, and of no use without its note.
                for file in here where file.hasSuffix(".jpg") && !here.contains(file.dropLast(4) + ".json") {
                    try files.removeItem(at: folder.appendingPathComponent(file))
                }
                call.resolve(["count": here.filter { $0.hasSuffix(".json") }.count])
            } catch {
                call.resolve(["failed": "list"])
            }
        }
    }

    private static func isId(_ id: String) -> Bool {
        id.range(of: "^[0-9a-f-]{36}$", options: .regularExpression) != nil
    }

    /// The phone's model as Apple names it to programs ("iPhone17,1").
    private static func model() -> String {
        var facts = utsname()
        uname(&facts)
        return withUnsafeBytes(of: &facts.machine) { String(decoding: $0.prefix { $0 != 0 }, as: UTF8.self) }
    }
}
#endif
