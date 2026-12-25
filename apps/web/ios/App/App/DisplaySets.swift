#if LABEL_CHECK
import Capacitor
import Foundation
import UIKit

/// A measure for the label check's own build, in no other: the pictures of a set (copied in from the Mac, or the
/// photos the person kept in the display try) are handed to the page one at a time, which reads each with the
/// app's own reader (DisplayPhoto.swift) and gives the answers back to be written beside the picture, for the Mac
/// to fetch and score (scripts/scan-check/displaySets.mjs). Everything stays in a folder the phone has confirmed
/// is out of its backups (DisplayTry.guarded). It never logs, and a failure answers its kind only.
@objc(DisplaySets)
class DisplaySets: CAPPlugin, CAPBridgedPlugin {
    let identifier = "DisplaySets"
    let jsName = "DisplaySets"
    let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "pictures", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "picture", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "keep", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "awake", returnType: CAPPluginReturnPromise)
    ]

    private let work = DispatchQueue(label: "display-sets", qos: .userInitiated)

    private static func isId(_ id: String) -> Bool {
        id.range(of: "^[0-9a-f-]{36}$", options: .regularExpression) != nil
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
        work.async {
            guard let folder = DisplayTry.guarded(name) else { return call.resolve(["failed": "backup"]) }
            let names = ((try? FileManager.default.contentsOfDirectory(atPath: folder.path)) ?? []).sorted()
            var all: [String] = []
            var waiting: [String] = []
            for name in names where name.hasSuffix(".jpg") && !name.hasSuffix(".original.jpg") {
                let id = String(name.dropLast(4))
                guard Self.isId(id), Self.json(folder.appendingPathComponent("\(id).json")) != nil
                else { continue }
                all.append(id)
                let said = Self.json(folder.appendingPathComponent("\(id).model.json"))
                if said?["kind"] as? String != kind || said?["asks"] as? String != asks { waiting.append(id) }
            }
            call.resolve(["pictures": all.count, "waiting": waiting])
        }
    }

    /// One picture's file as it is (`data`, base64) and the kind of device its note says (`device`).
    @objc func picture(_ call: CAPPluginCall) {
        let name = call.getString("folder") ?? ""
        let id = call.getString("id") ?? ""
        work.async {
            guard let folder = DisplayTry.guarded(name) else { return call.resolve(["failed": "backup"]) }
            guard Self.isId(id), let data = try? Data(contentsOf: folder.appendingPathComponent("\(id).jpg"))
            else { return call.resolve(["failed": "photo"]) }
            let note = Self.json(folder.appendingPathComponent("\(id).json"))
            call.resolve(["data": data.base64EncodedString(), "device": note?["device"] as? String ?? ""])
        }
    }

    /// Writes the page's `answers` for the picture `id` beside it, as `<id>.model.json`. Answers `ok` or `failed`.
    @objc func keep(_ call: CAPPluginCall) {
        let name = call.getString("folder") ?? ""
        let id = call.getString("id") ?? ""
        let answers = call.getObject("answers") ?? [:]
        work.async {
            guard let folder = DisplayTry.guarded(name) else { return call.resolve(["failed": "backup"]) }
            guard Self.isId(id), let data = try? JSONSerialization.data(withJSONObject: answers)
            else { return call.resolve(["failed": "name"]) }
            do {
                try data.write(
                    to: folder.appendingPathComponent("\(id).model.json"),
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
