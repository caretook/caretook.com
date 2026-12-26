#if LABEL_CHECK
import Capacitor
import Foundation
import UIKit

/// A measure for the label check's own build, in no other: the pictures of a set (copied in from the Mac, or the
/// photos the person kept in the display try) are handed to the page one at a time, which reads each with the
/// app's own reader (DisplayPhoto.swift) and gives the answers back to be written beside the picture, for the Mac
/// to fetch and score (scripts/scan-check/displaySets.mjs). Everything stays in a folder the phone has confirmed
/// is out of its backups (DisplayTry.guarded). It never logs, and a failure answers its kind only.
/// A set of made-up pages is read the same way by the app's still reader (TextCapture.readPicture, called by
/// the page), its answers kept as `<name>.text.json` (the page cut to the app's size) and
/// `<name>.full.text.json` (the picture as it is); Apple's reader of documents (DocumentRead.swift) leaves
/// `<name>.doc.json`.
@objc(DisplaySets)
class DisplaySets: CAPPlugin, CAPBridgedPlugin {
    let identifier = "DisplaySets"
    let jsName = "DisplaySets"
    let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "pictures", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "picture", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "keep", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "keepPicture", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "awake", returnType: CAPPluginReturnPromise)
    ]

    private let work = DispatchQueue(label: "display-sets", qos: .userInitiated)

    private static func isId(_ id: String) -> Bool {
        id.range(of: "^[A-Za-z0-9-]{1,64}$", options: .regularExpression) != nil
    }

    /// The files of answers a picture may have beside it: the model's, the still reader's, a sheet's.
    private static func answersName(_ call: CAPPluginCall) -> String {
        let named = call.getString("answers") ?? ""
        return ["text", "full.text", "sheet", "doc"].contains(named) ? named : "model"
    }

    private static func pictureFile(_ folder: URL, _ id: String) -> URL? {
        ["jpg", "png"].map { folder.appendingPathComponent("\(id).\($0)") }
            .first { FileManager.default.fileExists(atPath: $0.path) }
    }

    private static func json(_ file: URL) -> [String: Any]? {
        guard let data = try? Data(contentsOf: file) else { return nil }
        return (try? JSONSerialization.jsonObject(with: data)) as? [String: Any]
    }

    /// The pictures in the page's `folder` (made here if need be, so that it is the app's own): how many
    /// (`pictures`), and the ids of those with no answers yet under the page's `asks` mark (`waiting`).
    /// `failed`: `backup` when the phone doesn't confirm the folder stays out of its backups.
    @objc func pictures(_ call: CAPPluginCall) {
        let name = call.getString("folder") ?? ""
        let asks = call.getString("asks") ?? ""
        let kind = call.getString("kind") ?? ""
        let answers = Self.answersName(call)
        work.async {
            guard let folder = DisplayTry.guarded(name) else { return call.resolve(["failed": "backup"]) }
            let names = ((try? FileManager.default.contentsOfDirectory(atPath: folder.path)) ?? []).sorted()
            var all: [String] = []
            var waiting: [String] = []
            for name in names
            where (name.hasSuffix(".jpg") || name.hasSuffix(".png")) && !name.hasSuffix(".original.jpg") {
                let id = String(name.dropLast(4))
                // A display picture has a note saying its device; a made-up page needs none.
                guard Self.isId(id),
                    answers != "model" || Self.json(folder.appendingPathComponent("\(id).json")) != nil
                else { continue }
                all.append(id)
                let said = Self.json(folder.appendingPathComponent("\(id).\(answers).json"))
                if said?["kind"] as? String != kind || said?["asks"] as? String != asks { waiting.append(id) }
            }
            call.resolve(["pictures": all.count, "waiting": waiting])
        }
    }

    /// One picture's file as it is (`data`, base64), the kind of device its note says (`device`) and the note
    /// whole (`note`: a sheet's names its columns and may hold its question).
    @objc func picture(_ call: CAPPluginCall) {
        let name = call.getString("folder") ?? ""
        let id = call.getString("id") ?? ""
        work.async {
            guard let folder = DisplayTry.guarded(name) else { return call.resolve(["failed": "backup"]) }
            guard Self.isId(id), let file = Self.pictureFile(folder, id), let data = try? Data(contentsOf: file)
            else { return call.resolve(["failed": "photo"]) }
            let note = Self.json(folder.appendingPathComponent("\(id).json"))
            call.resolve([
                "data": data.base64EncodedString(), "device": note?["device"] as? String ?? "",
                "note": note ?? [:]
            ])
        }
    }

    /// Writes what the page was told of the picture `id` (`said`) beside it, as `<id>.model.json`,
    /// `<id>.text.json`, `<id>.full.text.json`, `<id>.sheet.json` or `<id>.doc.json`. Answers `ok` or `failed`.
    @objc func keep(_ call: CAPPluginCall) {
        let name = call.getString("folder") ?? ""
        let id = call.getString("id") ?? ""
        let said = call.getObject("said") ?? [:]
        let answers = Self.answersName(call)
        work.async {
            guard let folder = DisplayTry.guarded(name) else { return call.resolve(["failed": "backup"]) }
            guard Self.isId(id), let data = try? JSONSerialization.data(withJSONObject: said)
            else { return call.resolve(["failed": "name"]) }
            do {
                try data.write(
                    to: folder.appendingPathComponent("\(id).\(answers).json"),
                    options: [.atomic, .completeFileProtectionUntilFirstUserAuthentication])
                call.resolve(["ok": true])
            } catch {
                call.resolve(["failed": "write"])
            }
        }
    }

    /// Keeps a picture the page made (`data`, a JPEG in base64) as `<id>.jpg` in its `folder`, for the Mac to
    /// fetch: the camera guide's photos, which are taken on the phone. Answers `ok` or `failed`.
    @objc func keepPicture(_ call: CAPPluginCall) {
        let name = call.getString("folder") ?? ""
        let id = call.getString("id") ?? ""
        let data = Data(base64Encoded: call.getString("data") ?? "")
        work.async {
            guard let folder = DisplayTry.guarded(name) else { return call.resolve(["failed": "backup"]) }
            guard Self.isId(id), let data, !data.isEmpty else { return call.resolve(["failed": "name"]) }
            do {
                try data.write(
                    to: folder.appendingPathComponent("\(id).jpg"),
                    options: [.atomic, .completeFileProtectionUntilFirstUserAuthentication])
                call.resolve(["ok": true])
            } catch {
                call.resolve(["failed": "write"])
            }
        }
    }

    /// Keeps the screen on while `on` (a long read: a phone that sleeps stops it), and lets it sleep again.
    @objc func awake(_ call: CAPPluginCall) {
        let on = call.getBool("on") ?? false
        DispatchQueue.main.async {
            UIApplication.shared.isIdleTimerDisabled = on
            call.resolve()
        }
    }
}
#endif
