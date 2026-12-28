import AVFoundation
import Capacitor
import PDFKit
import UIKit
import Vision
import VisionKit

/// Reads printed text for the page (app/lib/native/textCapture.ts): Apple's live scanner, a photo, a PDF. It
/// knows nothing of what is read for. It never logs, and a failure answers its kind only: a message could hold
/// what was read.
@objc(TextCapture)
class TextCapture: CAPPlugin, CAPBridgedPlugin {
    let identifier = "TextCapture"
    let jsName = "TextCapture"
    let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "available", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "start", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "place", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "stop", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "hold", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "resume", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "openSettings", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "buzz", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "photo", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "readPicture", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "readPdf", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "sortText", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "step", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "light", returnType: CAPPluginReturnPromise)
    ]

    @MainActor weak var host: CaptureHostController? {
        didSet { host?.onLeft = { [weak self] in self?.ended("left") } }
    }

    /// Rises with each start and stop, so a start still waiting for the permission knows it is over.
    @MainActor private var turn = 0
    @MainActor private lazy var gate = SendGate(every: 0.1) { [weak self] in self?.send() }
    @MainActor private var current: [RecognizedItem] = []
    /// The scanner on show, to hold still and to let run again.
    @MainActor private weak var scanner: DataScannerViewController?
    /// How the running scan was asked for: a still's own camera takes the scanner's place for a moment, and the
    /// scanner that comes after it is made the same way.
    @MainActor private var way: (quality: DataScannerViewController.QualityLevel, languages: [String])?
    /// Rises with each word from the scanner.
    @MainActor private var said = 0
    /// The scan is held: a scanner still on its way to running waits for `resume`.
    @MainActor private var holding = false
    /// A still is being taken: a second tap meanwhile is answered at once, with no second camera.
    @MainActor private var shooting = false
    /// Our own session while it has, or may still take, the camera: a scan that starts meanwhile ends it first.
    @MainActor private var taking: StillTaker?
    /// Each item's printed rows, kept while it says the same.
    @MainActor private var rowsRead: [UUID: (said: String, rows: [Row]?)] = [:]

    @objc func available(_ call: CAPPluginCall) {
        Task { @MainActor in
            var answer = Self.phone()
            answer["camera"] = DataScannerViewController.isSupported
            answer["model"] = false
            call.resolve(answer)
        }
    }

    /// TRY ONLY, dropped before this lands: the page's own steps, by name.
    @objc func step(_ call: CAPPluginCall) {
        let name = call.getString("name") ?? "?"
        Task { @MainActor in
            TrySteps.say("page \(name)")
            call.resolve()
        }
    }

    // MARK: The light (TRY ONLY)

    /// The camera whose light is on. Every way the scanner loses its camera puts it out (`dim`).
    @MainActor private var lit: AVCaptureDevice?
    /// The person wants the light: it comes back with the next camera of the same scan (`relight`), until they tap it
    /// off or the scanner closes (`lightOut`).
    @MainActor private var wantsLight = false
    private static let lightQueue = DispatchQueue(label: "com.caretook.light")

    /// The phone's own light, on or off, beside the scan: nothing here stops or starts the scanner. Answers whether
    /// it is on. "light" tells the page when it went on or out by itself.
    @objc func light(_ call: CAPPluginCall) {
        let on = call.getBool("on") == true
        Task { @MainActor in
            guard on else {
                self.lightOut("tapped")
                return call.resolve(["on": false])
            }
            guard let scanner = self.scanner, scanner.isScanning, !self.shooting else {
                TrySteps.say("light refused: no scan runs")
                return call.resolve(["on": false])
            }
            self.wantsLight = true
            let went = await self.shine(scanner)
            call.resolve(["on": went])
            guard went else { return }
            try? await Task.sleep(for: .seconds(2))
            TrySteps.say("light 2 s on: \(self.eye()) runs=\(self.scanner?.isScanning ?? false)")
        }
    }

    /// The light of the camera this scanner has, on. False when it has none, or it was put out meanwhile.
    @MainActor private func shine(_ scanner: DataScannerViewController) async -> Bool {
        let (camera, by) = Self.camera(of: scanner)
        guard let camera, camera.hasTorch, camera.isTorchAvailable else {
            TrySteps.say("light refused: none by=\(by)")
            lightOut("refused")
            return false
        }
        // Before it is waited for: a stop that comes meanwhile puts it out after it.
        lit = camera
        let went = await Self.within(.seconds(2), else: false) { await Self.torch(camera, on: true) }
        TrySteps.say("light on ok=\(went) by=\(by) runs=\(scanner.isScanning)")
        guard lit === camera else { return false }
        if !went { lightOut("failed") }
        return went
    }

    /// The light that is wanted, on the camera of a scanner that has just been run: at the open, or the person's own
    /// back again. Never before the camera runs, where others saw it stop the picture: at the scanner's first word,
    /// or 1.5 seconds on, for in the dark no word may come. A camera may still drop it, so it looks once more.
    @MainActor private func relight(_ scanner: DataScannerViewController) {
        guard wantsLight else { return }
        let heard = said
        Task { @MainActor in
            try? await Task.sleep(for: .milliseconds(400))
            for _ in 0..<11 where said == heard { try? await Task.sleep(for: .milliseconds(100)) }
            guard wantsLight, lit == nil, !shooting, self.scanner === scanner else { return }
            TrySteps.say("light by itself: heard=\(said != heard) runs=\(scanner.isScanning)")
            guard scanner.isScanning else { return lightOut("no scan runs") }
            guard await shine(scanner) else { return }
            notifyListeners("light", data: ["on": true])
            try? await Task.sleep(for: .seconds(1))
            guard let camera = lit, !camera.isTorchActive, self.scanner === scanner else { return }
            TrySteps.say("light dropped: once more")
            _ = await shine(scanner)
        }
    }

    /// The light out while the scan is without a camera; the person still wants it.
    @MainActor private func dim(_ why: String) {
        guard let camera = lit else { return }
        lit = nil
        TrySteps.say("light off \(why)")
        Task { _ = await Self.torch(camera, on: false) }
    }

    /// The light out for good: tapped off, not to be had, or the scan is over.
    @MainActor private func lightOut(_ why: String) {
        let was = wantsLight || lit != nil
        wantsLight = false
        dim(why)
        if was { notifyListeners("light", data: ["on": false]) }
    }

    /// TRY ONLY: how the camera sees. How many things the scanner last had in view: some, and silent, is a picture
    /// that stands still; none is an empty view, or a dark one. Whether its session runs. For the dark: its
    /// sensitivity beside its most, how long it looks, how far short of enough light it falls (in stops), and
    /// whether the light burns. Never a word.
    @MainActor private func eye() -> String {
        guard let camera = lit ?? scanner.flatMap({ Self.camera(of: $0).0 }) else { return "eye=none" }
        let session = scanner.flatMap { Self.session(in: $0.view.layer) }
        let runs = session.map { $0.isInterrupted ? "interrupted" : $0.isRunning ? "yes" : "no" } ?? "?"
        return "things=\(current.count) session=\(runs) " + String(
            format: "iso=%.0f/%.0f exp=%.0fms short=%.1f lit=%@", camera.iso, camera.activeFormat.maxISO,
            camera.exposureDuration.seconds * 1000, camera.exposureTargetOffset, camera.isTorchActive ? "yes" : "no")
    }

    /// Off the main thread, in turn: the camera may keep whoever asks waiting.
    private static func torch(_ camera: AVCaptureDevice, on: Bool) async -> Bool {
        await withCheckedContinuation { said in
            lightQueue.async {
                guard (try? camera.lockForConfiguration()) != nil else { return said.resume(returning: false) }
                defer { camera.unlockForConfiguration() }
                let mode: AVCaptureDevice.TorchMode = on ? .on : .off
                guard camera.isTorchModeSupported(mode) else { return said.resume(returning: false) }
                camera.torchMode = mode
                said.resume(returning: true)
            }
        }
    }

    @MainActor private static func session(in layer: CALayer) -> AVCaptureSession? {
        if let found = (layer as? AVCaptureVideoPreviewLayer)?.session { return found }
        for one in layer.sublayers ?? [] {
            if let found = session(in: one) { return found }
        }
        return nil
    }

    /// TRY ONLY: a camera session's own word of an error or an interruption, by its number, for the log.
    @MainActor private lazy var hearsSessions: Void = {
        let center = NotificationCenter.default
        center.addObserver(forName: .AVCaptureSessionRuntimeError, object: nil, queue: .main) { note in
            let code = (note.userInfo?[AVCaptureSessionErrorKey] as? NSError)?.code ?? 0
            MainActor.assumeIsolated { TrySteps.say("session error \(code)") }
        }
        center.addObserver(forName: .AVCaptureSessionWasInterrupted, object: nil, queue: .main) { note in
            let why = note.userInfo?[AVCaptureSessionInterruptionReasonKey] as? Int ?? 0
            MainActor.assumeIsolated { TrySteps.say("session interrupted \(why)") }
        }
        center.addObserver(forName: .AVCaptureSessionInterruptionEnded, object: nil, queue: .main) { _ in
            MainActor.assumeIsolated { TrySteps.say("session interruption over") }
        }
    }()

    /// The camera the scanner itself has. Any other camera's light stops the scanner's picture, developers say
    /// (developer.apple.com/forums/thread/717017), so it is asked of the scanner's own session where that is found.
    @MainActor private static func camera(of scanner: DataScannerViewController) -> (AVCaptureDevice?, String) {
        let inputs = session(in: scanner.view.layer)?.inputs ?? []
        if let own = inputs.compactMap({ ($0 as? AVCaptureDeviceInput)?.device }).first(where: { $0.hasTorch }) {
            return (own, "session")
        }
        if #available(iOS 17, *), let preferred = AVCaptureDevice.userPreferredCamera, preferred.position == .back {
            return (preferred, "preferred")
        }
        return (AVCaptureDevice.default(for: .video), "default")
    }

    // MARK: The live scanner

    /// Answers `ok` once the camera runs, or `failed` with the kind.
    @objc func start(_ call: CAPPluginCall) {
        let window = Self.window(of: call)
        let quality: DataScannerViewController.QualityLevel = call.getBool("fast") == true ? .fast : .accurate
        let asked = Self.asked(by: call)
        // The light from the open on: asked for only once the scanner runs (`relight`), and a scan without it if not.
        let light = call.getBool("light") == true
        Task { @MainActor in
            let fail: @MainActor (String) -> Void = { why in
                TrySteps.say("start failed \(why)")
                call.resolve(["failed": why])
            }
            self.turn += 1
            let mine = self.turn
            self.holding = false
            _ = self.hearsSessions
            TrySteps.say("start")
            self.lightOut("start")
            self.forget()
            guard DataScannerViewController.isSupported, let host = self.host else {
                return fail("unsupported")
            }
            // Before anything is waited for: a `place` that comes meanwhile is the newer word, and stays.
            host.place(in: window)
            guard await AVCaptureDevice.requestAccess(for: .video) else {
                let restricted = AVCaptureDevice.authorizationStatus(for: .video) == .restricted
                return fail(restricted ? "cameraRestricted" : "cameraDenied")
            }
            guard mine == self.turn else { return fail("stopped") }
            // A still's own camera from the scan before (the phone was locked mid-shot): it ends first, or the
            // two would hold one camera.
            if let taking = self.taking {
                _ = await Self.within(.seconds(2), else: false) { await taking.stop(); return true }
                guard mine == self.turn else { return fail("stopped") }
            }

            let languages = Self.languages(asked, DataScannerViewController.supportedTextRecognitionLanguages)
            self.way = (quality, languages)
            let scanner = self.newScanner(quality, languages)
            host.show(scanner)
            do {
                try scanner.startScanning()
            } catch {
                // A view only just added may not be ready: once more, a moment later.
                try? await Task.sleep(for: .milliseconds(300))
                guard mine == self.turn else { return fail("stopped") }
                do {
                    try scanner.startScanning()
                } catch {
                    host.removeScanner()
                    return fail(Self.kind(of: error))
                }
            }
            TrySteps.say("started runs=\(scanner.isScanning)")
            self.mind(for: Self.firstSilence)
            self.watch(scanner)
            self.wantsLight = light
            self.relight(scanner)
            // For a recording's header: nothing of what is read.
            var reader = Self.phone()
            reader["level"] = quality == .fast ? "fast" : "accurate"
            reader["frame"] = ["width": scanner.view.bounds.width, "height": scanner.view.bounds.height]
            reader["scale"] = scanner.view.window?.screen.scale ?? UIScreen.main.scale
            reader["languages"] = languages
            call.resolve(["ok": true, "reader": reader])
        }
    }

    @MainActor private func newScanner(
        _ quality: DataScannerViewController.QualityLevel, _ languages: [String]
    ) -> DataScannerViewController {
        let scanner = DataScannerViewController(
            recognizedDataTypes: [
                .text(languages: languages),
                .barcode(symbologies: Array(Self.barcodes.keys))
            ],
            qualityLevel: quality,
            recognizesMultipleItems: true,
            isHighFrameRateTrackingEnabled: true,
            isPinchToZoomEnabled: false,
            isGuidanceEnabled: false,
            isHighlightingEnabled: false
        )
        scanner.delegate = self
        self.scanner = scanner
        return scanner
    }

    /// Moves the camera to where the page shows it.
    @objc func place(_ call: CAPPluginCall) {
        let window = Self.window(of: call)
        Task { @MainActor in
            self.host?.place(in: window)
            call.resolve()
        }
    }

    @objc func openSettings(_ call: CAPPluginCall) {
        Task { @MainActor in
            if let page = URL(string: UIApplication.openSettingsURLString) { await UIApplication.shared.open(page) }
            call.resolve()
        }
    }

    /// One short buzz, for a person whose eyes are on the bottle.
    @objc func buzz(_ call: CAPPluginCall) {
        Task { @MainActor in
            // The double tap of "done": a single light one was missed in a hand that is turning a bottle.
            UINotificationFeedbackGenerator().notificationOccurred(.success)
            call.resolve()
        }
    }

    /// The scan said to stop: nothing more is sent. The scanner itself runs on, so going on is no new start of the
    /// camera, with its seconds of silence and its light out; the page dims the picture. Not proven on a phone.
    @objc func hold(_ call: CAPPluginCall) {
        Task { @MainActor in
            self.holding = true
            TrySteps.say("hold")
            self.gate.drop()
            call.resolve()
        }
    }

    /// On with a scan that was held.
    @objc func resume(_ call: CAPPluginCall) {
        Task { @MainActor in
            self.holding = false
            TrySteps.say("resume runs=\(self.scanner?.isScanning ?? false) \(self.eye())")
            // Stopped meanwhile, on purpose: a hand-over lets go of a hold as its screen closes, and nothing failed.
            guard self.way != nil else { return call.resolve() }
            // A scanner already gone can't start: that is told as a failure too, not left unsaid.
            guard let scanner = self.scanner else {
                self.ended("failed")
                return call.resolve()
            }
            // It ran all along: what is in view now is said at once, nothing too, so the page never waits on a change.
            if scanner.isScanning {
                self.mind(for: self.current.isEmpty ? Self.firstSilence : Self.stillSilence)
                self.send()
                return call.resolve()
            }
            // It stopped by itself: it starts as a scan does. One that won't start again reads nothing: the page is
            // told, as Android's is, and never waits on a picture that stands still (B-3672).
            self.forget()
            self.dim("the scanner had stopped")
            do {
                try scanner.startScanning()
                self.mind(for: Self.silence)
                self.relight(scanner)
                self.send()
            } catch {
                self.host?.removeScanner()
                self.ended("failed")
            }
            call.resolve()
        }
    }

    /// A scanner whose place another camera takes: it says no more and gives its camera back. One stuck on a still
    /// may keep its session running past its own stop, and the next picture would stay black: stopped by hand then.
    @MainActor private func letGo(_ scanner: DataScannerViewController?) async {
        guard let scanner else { return }
        let session = Self.session(in: scanner.view.layer)
        scanner.delegate = nil
        scanner.stopScanning()
        guard let session else { return }
        let kept = Kept(session: session)
        let went = await Self.within(.seconds(1), else: nil as Bool?) { await kept.stop() }
        TrySteps.say("let go by hand=\(went.map { $0 ? "yes" : "no" } ?? "stuck")")
    }

    /// A scanner's session, stopped off the main thread: it may keep whoever asks waiting.
    private struct Kept: @unchecked Sendable {
        let session: AVCaptureSession
        /// Whether it still ran, and had to be stopped.
        func stop() async -> Bool {
            await withCheckedContinuation { said in
                TextCapture.lightQueue.async {
                    let ran = session.isRunning
                    if ran { session.stopRunning() }
                    said.resume(returning: ran)
                }
            }
        }
    }

    /// Whether the scanner on show has no camera running: its picture is black, however it says it scans. One the
    /// phone interrupted is not: that ends, or the scan does.
    @MainActor private func isDead(_ scanner: DataScannerViewController) -> Bool {
        guard scanner.isScanning else { return true }
        guard let session = Self.session(in: scanner.view.layer) else { return false }
        return !session.isRunning && !session.isInterrupted
    }

    /// A new scanner in the place of the one on show, which is let go: made as the first was, and run.
    @MainActor private func runFresh(
        in host: CaptureHostController, _ way: (quality: DataScannerViewController.QualityLevel, languages: [String])
    ) async {
        let mine = turn
        dim("a fresh scanner")
        let last = host.scanner
        await letGo(last)
        // A photo asked for meanwhile puts up a fresh scanner of its own.
        guard mine == turn, !shooting, host.scanner === last else { return }
        // What the last one had in view is no part of what this one sees.
        forget()
        let scanner = newScanner(way.quality, way.languages)
        host.show(scanner)
        defer { TrySteps.say("fresh runs=\(scanner.isScanning)") }
        if (try? scanner.startScanning()) == nil {
            // A view only just added may not be ready: once more, a moment later, as at the start.
            try? await Task.sleep(for: .milliseconds(300))
            guard mine == turn, self.scanner === scanner else { return }
            if (try? scanner.startScanning()) == nil {
                host.removeScanner()
                return ended("failed")
            }
        }
        mind(for: Self.firstSilence, mayFresh: false)
        watch(scanner)
        relight(scanner)
        send()
    }

    /// How long a scanner may say nothing before a fresh one takes its place: it may be dead without a word. One
    /// run again; one just started, which is slower to its first word (up to 6.4 seconds on a phone), or one that
    /// last said nothing is in view; and one that has things in view, which says so many times a second while it lives.
    private static let silence: Duration = .seconds(3)
    private static let firstSilence: Duration = .seconds(8)
    private static let stillSilence: Duration = .seconds(4)

    /// The scanner on show is minded for as long as it is there (`watch`): since when it says nothing, how long it
    /// may, and whether a fresh one may still come. One fresh one a silence: the next only once words have come
    /// again, so a phone laid down doesn't start its camera over and over.
    @MainActor private var quietSince = ContinuousClock.now
    @MainActor private var quietFor = TextCapture.firstSilence
    @MainActor private var mayFresh = true
    @MainActor private var quietSaid = false

    @MainActor private func mind(for silence: Duration, mayFresh: Bool = true) {
        quietSince = .now
        quietFor = silence
        self.mayFresh = mayFresh
        quietSaid = false
    }

    @MainActor private func watch(_ scanner: DataScannerViewController) {
        let mine = turn
        Task { @MainActor in
            var deadSince: ContinuousClock.Instant?
            while true {
                try? await Task.sleep(for: .milliseconds(250))
                guard mine == turn, self.scanner === scanner else { return }
                // Nobody waits on it, or a photo has the camera (ours, or the phone's own camera screen over the page):
                // its silence counts from when somebody does.
                if holding || shooting || host?.presentedViewController != nil
                    || host?.web.presentedViewController != nil {
                    quietSince = .now
                    deadSince = nil
                    continue
                }
                // No camera behind the picture: a fresh scanner sooner, and where that one has none either the page
                // is told, which says so with the way to start it again. Never a black picture that says nothing.
                deadSince = isDead(scanner) ? (deadSince ?? .now) : nil
                if let since = deadSince,
                    ContinuousClock.now - since >= (mayFresh ? Self.stillSilence : Self.firstSilence) {
                    TrySteps.say("dead: \(mayFresh ? "a fresh one" : "the page is told") \(eye())")
                    if mayFresh, let host, host.scanner === scanner, let way {
                        return await runFresh(in: host, way)
                    }
                    host?.removeScanner()
                    return ended("failed")
                }
                let quiet = ContinuousClock.now - quietSince
                if quiet >= Self.silence, !quietSaid {
                    quietSaid = true
                    TrySteps.say("quiet 3 s \(eye())")
                }
                guard mayFresh, quiet >= quietFor, let host, host.scanner === scanner, let way else { continue }
                TrySteps.say("silent: a fresh one things=\(current.count)")
                return await runFresh(in: host, way)
            }
        }
    }

    @objc func stop(_ call: CAPPluginCall) {
        Task { @MainActor in
            self.turn += 1
            TrySteps.say("stop")
            self.lightOut("stop")
            self.way = nil
            self.forget()
            self.host?.removeScanner()
            call.resolve()
        }
    }

    /// One still of what the live view shows, as a JPEG (base64) with its size in pixels as it stands upright: the
    /// page draws over the live view, so a photo taken here is aimed by what the page shows. In memory only,
    /// handed to the page and dropped.
    ///
    /// The scanner's own `capturePhoto()` is asked first and given a moment (`quick`): on a phone it answered
    /// in a fifth of a second over a page, and over a device's lit screen held close it stopped the picture and
    /// never answered (B-4037; the cause is not known). When it hasn't answered, the scanner rests, a camera
    /// session of our own takes the photo with its picture shown in the scanner's place (`StillTaker`: the photo
    /// output every camera app uses), and a fresh scanner starts, made as the first was, whether or not a photo
    /// came. Each stage ends by itself, so this always answers. `failed`: `none` when no scan runs, `camera` when
    /// our session would not start, `failed` when it gave no photo: a kind, never an error's words. `times`: the
    /// milliseconds from the call to each stage's end (`scanner`: its own still or its moment over; then
    /// `started`, `settled`, `taken`, `back`). `by`: `scanner` or `own`. `camera`: our session's lens, whether
    /// it was still focusing, its zoom and its focus place in hundredths; `before`: the same as the tap came.
    @objc func photo(_ call: CAPPluginCall) {
        // `own`: a device is in view, held close as its guide asks, where the scanner's own still hangs: our own
        // session at once, with no moment lost on a call that won't answer.
        let ownFirst = call.getBool("own") == true
        Task { @MainActor in
            let clock = ContinuousClock()
            let began = clock.now
            let passed: () -> Int = {
                let gone = (clock.now - began).components
                return Int(gone.seconds) * 1000 + Int(gone.attoseconds / 1_000_000_000_000_000)
            }
            TrySteps.say("still asked own=\(ownFirst)")
            guard let host = self.host, host.scanner != nil, let way = self.way else {
                TrySteps.say("still refused: no scan")
                return call.resolve(["failed": "none"])
            }
            guard !self.shooting else {
                TrySteps.say("still refused: one is on its way")
                return call.resolve(["failed": "failed"])
            }
            self.shooting = true
            defer { self.shooting = false }
            let mine = self.turn
            var times: [String: Int] = [:]
            // As the tap comes, while the scanner has the camera: what the lens is doing (see `StillTaker.look`).
            let before = StillTaker.look()
            let quick = ownFirst ? nil : await self.quickStill()
            if !ownFirst { times["scanner"] = passed() }
            TrySteps.say("still came=\(quick != nil) runs=\(self.scanner?.isScanning ?? false)")
            if let quick, let jpeg = quick.jpegData(compressionQuality: 0.9) {
                return call.resolve([
                    "data": jpeg.base64EncodedString(),
                    "width": Int((quick.size.width * quick.scale).rounded()),
                    "height": Int((quick.size.height * quick.scale).rounded()),
                    "times": times,
                    "by": "scanner",
                    "before": before
                ])
            }
            guard mine == self.turn, host.scanner != nil else {
                return call.resolve(["failed": "failed", "times": times, "before": before])
            }
            // From the tap until the scanner is back nothing moves on the screen (`holdFrame`).
            let held = host.holdFrame()
            TrySteps.say("picture held: \(held ? "the scanner's" : "none came, dark")")
            // One camera, one user: the scanner lets it go first, and says no more (a camera it lost would
            // otherwise end the scan under the photo).
            self.gate.drop()
            await self.letGo(host.scanner)
            self.dim("our own camera")
            // The app may lie on its side: the photo and the picture shown stand as the screen does.
            let angle: CGFloat
            switch host.view.window?.windowScene?.interfaceOrientation {
            case .landscapeRight: angle = 0
            case .landscapeLeft: angle = 180
            case .portraitUpsideDown: angle = 270
            default: angle = 90
            }
            let taker = StillTaker(angle: angle)
            self.taking = taker
            // Made before the session runs: a layer joined to a running session stalls it a moment.
            let picture = taker.preview
            // Every wait on the camera has its limit here, outside the camera's own queue: a camera that
            // blocks there can't hold this call.
            let ready = await Self.within(.seconds(3), else: false) { await taker.start() }
            TrySteps.say("own camera ready=\(ready)")
            times["started"] = passed()
            var data: Data?
            var camera: [String: Any] = [:]
            if ready, mine == self.turn {
                host.showStand(picture)
                // Before it settles: the photo is weighed for the light it is taken in.
                if self.wantsLight {
                    _ = await Self.within(.seconds(1), else: false) { await taker.light(); return true }
                }
                await taker.settled()
                times["settled"] = passed()
                camera = taker.said()
                data = await Self.within(.seconds(4), else: nil) { await taker.take() }
                times["taken"] = passed()
            }
            _ = await Self.within(.seconds(2), else: false) { await taker.stop(); return true }
            if self.taking === taker { self.taking = nil }
            // The scanner again, unless the scan was stopped or left meanwhile.
            if mine == self.turn {
                self.forget()
                let scanner = self.newScanner(way.quality, way.languages)
                host.show(scanner)
                if (try? scanner.startScanning()) == nil {
                    try? await Task.sleep(for: .milliseconds(300))
                    if mine == self.turn, (try? scanner.startScanning()) == nil {
                        host.removeScanner()
                        self.ended("failed")
                    }
                }
                if mine == self.turn {
                    // No photo came: the camera may be stuck, and the scanner on show black.
                    self.mind(for: data == nil ? Self.stillSilence : Self.firstSilence)
                    self.watch(scanner)
                    self.relight(scanner)
                    self.send()
                }
            } else {
                host.removeStand()
                host.dropFrame()
            }
            // The light comes back under it too, where it was on.
            host.letFrameGo { [weak self] in
                guard let self else { return true }
                return !self.wantsLight || self.lit?.isTorchActive == true
            }
            times["back"] = passed()
            TrySteps.say("own camera photo=\(data != nil) back runs=\(self.scanner?.isScanning ?? false)")
            guard let data, let photo = UIImage(data: data), let jpeg = photo.jpegData(compressionQuality: 0.9)
            else {
                return call.resolve([
                    "failed": ready ? "failed" : "camera", "times": times, "camera": camera, "before": before
                ])
            }
            call.resolve([
                "data": jpeg.base64EncodedString(),
                "width": Int((photo.size.width * photo.scale).rounded()),
                "height": Int((photo.size.height * photo.scale).rounded()),
                "times": times,
                "by": "own",
                "camera": camera,
                "before": before
            ])
        }
    }

    /// How long the scanner's own still may take: it comes in about 0.2 s when it comes at all.
    private static let quick: Duration = .milliseconds(700)

    /// The scanner's own still, or nil when it failed, there is none (before iOS 17) or it hasn't come in time.
    /// A still that comes later is dropped.
    @MainActor private func quickStill() async -> UIImage? {
        guard #available(iOS 17, *), let scanner else { return nil }
        let once = Once()
        return await withCheckedContinuation { (said: CheckedContinuation<UIImage?, Never>) in
            Task { @MainActor in
                let photo = try? await scanner.capturePhoto()
                TrySteps.say("capture answered photo=\(photo != nil)")
                if once.first() { said.resume(returning: photo) }
            }
            Task { @MainActor in
                try? await Task.sleep(for: Self.quick)
                if once.first() { said.resume(returning: nil) }
            }
        }
    }

    /// `work`'s answer, or `late` when it hasn't come within `limit`: what comes later is dropped.
    @MainActor private static func within<T: Sendable>(
        _ limit: Duration, else late: T, _ work: @escaping @Sendable () async -> T
    ) async -> T {
        let once = Once()
        return await withCheckedContinuation { (said: CheckedContinuation<T, Never>) in
            Task { @MainActor in
                let answer = await work()
                if once.first() { said.resume(returning: answer) }
            }
            Task { @MainActor in
                try? await Task.sleep(for: limit)
                if once.first() { said.resume(returning: late) }
            }
        }
    }

    /// Answers once: the still, or that it came too late.
    @MainActor private final class Once {
        private var done = false
        func first() -> Bool {
            if done { return false }
            done = true
            return true
        }
    }

    /// The live scanner's still, or nil when none runs or the iOS is before 17; a capture that fails throws.
    @MainActor func liveStill() async throws -> UIImage? {
        guard #available(iOS 17, *), let scanner else { return nil }
        return try await scanner.capturePhoto()
    }

    /// The same, a failed capture as nil too.
    @MainActor func livePhoto() async -> UIImage? {
        try? await liveStill()
    }

    /// The scan ended by itself: the app left, or the camera went away.
    @MainActor private func ended(_ why: String) {
        turn += 1
        TrySteps.say("ended \(why)")
        lightOut("ended")
        forget()
        notifyListeners("ended", data: ["why": why])
    }

    @MainActor private func forget() {
        gate.drop()
        current = []
        rowsRead = [:]
    }

    /// Everything in view, at most ten times a second, the last change always sent.
    @MainActor private func changed(_ items: [RecognizedItem]) {
        current = items
        said += 1
        mind(for: items.isEmpty ? Self.firstSilence : Self.stillSilence, mayFresh: mayFresh || !items.isEmpty)
        TrySteps.sees(items.count)
        if !holding { gate.changed() }
    }

    @MainActor private func send() {
        guard !holding, let scanner = host?.scanner, let page = host?.web.webView else { return }
        var lines: [[String: Any]] = []
        var barcodes: [[String: Any]] = []
        for item in current {
            switch item {
            case .text(let text):
                let corners = [
                    item.bounds.topLeft, item.bounds.topRight, item.bounds.bottomRight, item.bounds.bottomLeft
                ].map { page.convert($0, from: scanner.view) }
                let rows = rows(of: text)
                let weighed = text.observation.topCandidates(Self.weighed)
                for (i, row) in Self.scored(rows ?? [Row(text: text.transcript)], by: weighed).enumerated() {
                    var line = row.place(in: corners)
                    line["id"] = "\(item.id.uuidString)/\(i)"
                    #if DEBUG
                    // For the label check: how many rows the item held, -1 when their places aren't known.
                    line["split"] = rows.map { $0.count - 1 } ?? -1
                    #endif
                    lines.append(line)
                }
            case .barcode(let code):
                guard let value = code.payloadStringValue else { continue }
                barcodes.append(["value": value, "kind": Self.barcodes[code.observation.symbology] ?? "other"])
            @unknown default:
                continue
            }
        }
        notifyListeners("text", data: ["lines": lines, "barcodes": barcodes])
    }

    /// A printed row, and where it stands in its item, in parts of the item's width and height.
    private struct Row {
        var text: String
        var left: CGFloat = 0, right: CGFloat = 1, top: CGFloat = 0, bottom: CGFloat = 1
        /// How sure the reader was, 0 to 1, and the readings it weighed after this one (`scored`).
        var confidence: Double?
        var others: [[String: Any]] = []

        /// Its middle, its own width and height, and its lean, in the item whose `corners` go clockwise from the
        /// top left. The page turns the label level: an upright box round a leaning row would reach its neighbors.
        func place(in corners: [CGPoint]) -> [String: Any] {
            let origin = corners[0]
            let across = CGVector(dx: corners[1].x - origin.x, dy: corners[1].y - origin.y)
            let down = CGVector(dx: corners[3].x - origin.x, dy: corners[3].y - origin.y)
            let u: CGFloat = (left + right) / 2
            let v: CGFloat = (top + bottom) / 2
            let x: CGFloat = origin.x + u * across.dx + v * down.dx
            let y: CGFloat = origin.y + u * across.dy + v * down.dy
            let width: CGFloat = hypot(across.dx, across.dy) * (right - left)
            let height: CGFloat = hypot(down.dx, down.dy) * (bottom - top)
            let box = CGRect(x: x - width / 2, y: y - height / 2, width: width, height: height)
            var line: [String: Any] = [
                "text": text, "box": TextCapture.box(box), "tilt": Double(atan2(across.dy, across.dx))
            ]
            if let confidence { line["confidence"] = confidence }
            if !others.isEmpty { line["others"] = others }
            return line
        }
    }

    /// How many readings of an item are asked for: the one given, and the two the reader weighed after it.
    private static let weighed = 3

    /// The rows with how sure the reader was of them, and its second and third readings: kept for a recording to
    /// be scored by later, and read by no rule. The reader weighs an item whole, so each row carries its item's
    /// confidence; another reading is parted over the rows by their word counts when it has as many words, and
    /// otherwise stands whole on the first row, marked `item`. Asked for each time an item is sent, not kept with
    /// its rows: the reader may grow surer of words it already said.
    private static func scored(_ rows: [Row], by read: [VNRecognizedText]) -> [Row] {
        guard let first = read.first, !rows.isEmpty else { return rows }
        var rows = rows
        let counts = rows.map { $0.text.split(whereSeparator: \.isWhitespace).count }
        for i in rows.indices { rows[i].confidence = Double(first.confidence) }
        for other in read.dropFirst() {
            let words = other.string.split(whereSeparator: \.isWhitespace)
            if rows.count == 1 {
                rows[0].others.append(["text": other.string, "confidence": Double(other.confidence)])
            } else if words.count == counts.reduce(0, +) {
                var from = 0
                for (i, count) in counts.enumerated() {
                    let text = words[from..<from + count].joined(separator: " ")
                    rows[i].others.append(["text": text, "confidence": Double(other.confidence)])
                    from += count
                }
            } else {
                rows[0].others.append(["text": other.string, "confidence": Double(other.confidence), "item": true])
            }
        }
        return rows
    }

    @MainActor private func rows(of item: RecognizedItem.Text) -> [Row]? {
        if let read = rowsRead[item.id], read.said == item.transcript { return read.rows }
        let rows = Self.rows(of: item.transcript, in: item.observation)
        rowsRead[item.id] = (item.transcript, rows)
        return rows
    }

    /// The scanner says a whole label as one item, its rows run together with spaces: directions would swallow the
    /// medicine's name under them, and a turned bottle would swap one side's rows for the other's. A word that
    /// stands lower than the one before it, and starts further left than its middle, begins a row. Measured along
    /// the text, so a tilted label is no different. Nil when the words' places aren't known.
    private static func rows(of said: String, in seen: VNRecognizedTextObservation) -> [Row]? {
        guard let read = seen.topCandidates(1).first, read.string == said else { return nil }
        let across = CGVector(dx: seen.topRight.x - seen.topLeft.x, dy: seen.topRight.y - seen.topLeft.y)
        let down = CGVector(dx: seen.bottomLeft.x - seen.topLeft.x, dy: seen.bottomLeft.y - seen.topLeft.y)
        /// How far along a side of the item a point is, in parts of that side.
        func along(_ side: CGVector, _ point: CGPoint) -> CGFloat {
            let length = max(side.dx * side.dx + side.dy * side.dy, .ulpOfOne)
            return ((point.x - seen.topLeft.x) * side.dx + (point.y - seen.topLeft.y) * side.dy) / length
        }
        var rows: [Row] = []
        var last: (middle: CGFloat, top: CGFloat, bottom: CGFloat)?
        for word in said.split(whereSeparator: \.isWhitespace) {
            guard let box = try? read.boundingBox(for: word.startIndex..<word.endIndex) else { return nil }
            let left = along(across, box.topLeft), right = along(across, box.topRight)
            let top = along(down, box.topLeft), bottom = along(down, box.bottomLeft)
            let lower = last.map { left < $0.middle && top - $0.top > ($0.bottom - $0.top) / 2 } ?? true
            if lower || said[..<word.startIndex].last == "\n" {
                rows.append(Row(text: String(word), left: left, right: right, top: top, bottom: bottom))
            } else {
                let row = rows[rows.count - 1]
                rows[rows.count - 1] = Row(
                    text: row.text + " " + word, left: min(row.left, left), right: max(row.right, right),
                    top: min(row.top, top), bottom: max(row.bottom, bottom))
            }
            last = ((left + right) / 2, top, bottom)
        }
        return rows.isEmpty ? nil : rows
    }

    // MARK: A photo, a PDF

    /// A photo's lines, top to bottom, and its barcodes, read in memory and dropped.
    @objc func readPicture(_ call: CAPPluginCall) {
        let level = Self.level(of: call)
        let asked = Self.asked(by: call)
        guard let data = Data(base64Encoded: call.getString("data") ?? ""),
            let photo = UIImage(data: data), let image = photo.cgImage
        else { return call.resolve(["failed": "unreadable"]) }
        let way = CGImagePropertyOrientation(photo.imageOrientation)
        DispatchQueue.global(qos: .userInitiated).async {
            do {
                call.resolve(try Self.read(image, way, level, asked, below: 0).answer)
            } catch {
                call.resolve(["failed": "unreadable"])
            }
        }
    }

    /// A long PDF isn't a label: its first pages only.
    private static let pageLimit = 20
    /// A drawn page's longer side, in pixels: small print stays readable.
    private static let pageSize: CGFloat = 2600

    /// A PDF's lines: a page's own text when it has any, else the page drawn and read. So is one of `pictures`
    /// (indexes), a scan with a line typed over it. `drawn`: some page was.
    @objc func readPdf(_ call: CAPPluginCall) {
        let level = Self.level(of: call)
        let asked = Self.asked(by: call)
        let pictures = Set((call.getArray("pictures") ?? []).compactMap { ($0 as? NSNumber)?.intValue })
        guard let data = Data(base64Encoded: call.getString("data") ?? ""),
            let document = PDFDocument(data: data), !document.isLocked
        else { return call.resolve(["failed": "unreadable"]) }
        DispatchQueue.global(qos: .userInitiated).async {
            let pages = (0..<min(document.pageCount, Self.pageLimit)).compactMap(document.page(at:))
            var all = Page()
            var drawn = false
            do {
                for (index, page) in pages.enumerated() {
                    var one = Self.ownText(of: page, below: all.bottom)
                    if one.lines.isEmpty || pictures.contains(index) {
                        if let image = Self.draw(page) {
                            one = try Self.read(image, .up, level, asked, below: all.bottom)
                            drawn = true
                        } else if one.lines.isEmpty {
                            continue
                        }
                    }
                    // Each page leans its own way: the page turns them level one by one.
                    one.lines = one.lines.map { $0.merging(["page": index]) { _, new in new } }
                    all.add(one)
                }
            } catch {
                return call.resolve(["failed": "unreadable"])
            }
            var answer = all.answer
            answer["pages"] = document.pageCount
            answer["pagesRead"] = pages.count
            answer["drawn"] = drawn
            call.resolve(answer)
        }
    }

    /// What one page gives. `bottom`: where the next page's lines start, so a line keeps its place.
    private struct Page {
        var lines: [[String: Any]] = []
        var barcodes: [[String: Any]] = []
        var bottom: CGFloat = 0

        mutating func add(_ page: Page) {
            lines += page.lines
            barcodes += page.barcodes
            bottom = page.bottom
        }

        var answer: [String: Any] { ["lines": lines, "barcodes": barcodes] }
    }

    private static func ownText(of page: PDFPage, below top: CGFloat) -> Page {
        let bounds = page.bounds(for: .cropBox)
        var read = Page(bottom: top + bounds.height)
        for line in page.selection(for: bounds)?.selectionsByLine() ?? [] {
            guard let text = line.string?.trimmingCharacters(in: .whitespacesAndNewlines), !text.isEmpty else {
                continue
            }
            // A table's row comes as one line: its cells are told apart by where their letters stand. Where
            // that gives other words than the line's own, the line stays whole.
            var parts = cells(of: line, on: page)
            let bare = { (said: String) in said.filter { !$0.isWhitespace } }
            if bare(parts.map(\.text).joined()) != bare(text) { parts = [(text, line.bounds(for: page))] }
            for (said, at) in parts {
                // A PDF counts up from its foot.
                let box = CGRect(
                    x: at.minX - bounds.minX, y: top + bounds.maxY - at.maxY, width: at.width, height: at.height)
                read.lines.append(["text": said, "box": Self.box(box)])
            }
        }
        return read
    }

    /// Letters further apart than this, in the height of a letter's own box, are two cells. The website's
    /// reader (webPdf.ts) parts a line at 1.5 of its own letters' width (`CELL_GAP`), or at 0.8 of its type's
    /// size where it can't tell a letter's width (`CELL_GAP_TALL`); a letter's box here stands about a fifth
    /// taller than the type, so this is near that second gap.
    private static let cellGap: CGFloat = 0.65

    /// A line's cells, each with its place on the page: its words, parted at every wide gap.
    private static func cells(of line: PDFSelection, on page: PDFPage) -> [(text: String, at: CGRect)] {
        guard let whole = page.string as NSString? else { return [] }
        let tall = max(line.bounds(for: page).height, 1)
        var found: [(text: String, at: CGRect)] = []
        var text = ""
        var box = CGRect.null
        var last = CGRect.null
        func close() {
            let said = text.trimmingCharacters(in: .whitespacesAndNewlines)
            if !said.isEmpty, !box.isNull { found.append((said, box)) }
            text = ""
            box = .null
        }
        for index in 0..<line.numberOfTextRanges(on: page) {
            let range = line.range(at: index, on: page)
            guard range.location != NSNotFound, NSMaxRange(range) <= whole.length else { return [] }
            for at in range.location..<NSMaxRange(range) {
                let letter = whole.substring(with: NSRange(location: at, length: 1))
                if letter.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty {
                    if !text.isEmpty { text += " " }
                    continue
                }
                // The page's string counts line ends that `characterBounds(at:)` doesn't: a selection of the
                // one letter is placed by the string's own count.
                guard let one = page.selection(for: NSRange(location: at, length: 1)) else { continue }
                let place = one.bounds(for: page)
                if place.isEmpty { continue }
                if !last.isNull, place.minX - last.maxX > cellGap * last.height || place.minX < last.minX - tall {
                    close()
                }
                text += letter
                box = box.union(place)
                last = place
            }
        }
        close()
        return found
    }

    private static func draw(_ page: PDFPage) -> CGImage? {
        let bounds = page.bounds(for: .cropBox)
        guard bounds.width > 0, bounds.height > 0 else { return nil }
        let scale = pageSize / max(bounds.width, bounds.height)
        let turned = page.rotation % 180 != 0
        let size = CGSize(
            width: (turned ? bounds.height : bounds.width) * scale,
            height: (turned ? bounds.width : bounds.height) * scale)
        return page.thumbnail(of: size, for: .cropBox).cgImage
    }

    private static func read(
        _ image: CGImage,
        _ way: CGImagePropertyOrientation,
        _ level: VNRequestTextRecognitionLevel,
        _ asked: [String],
        below top: CGFloat
    ) throws -> Page {
        let text = VNRecognizeTextRequest()
        text.recognitionLevel = level
        text.recognitionLanguages = languages(asked, (try? text.supportedRecognitionLanguages()) ?? [])
        // A label's words are names and numbers: a "corrected" one is a wrong one.
        text.usesLanguageCorrection = false
        let codes = VNDetectBarcodesRequest()
        codes.symbologies = Array(barcodes.keys)
        let picture = VNImageRequestHandler(cgImage: image, orientation: way)
        try picture.perform([text])
        // Apart: a phone that can't look for barcodes (a simulator can't) still reads the words.
        do {
            try picture.perform([codes])
        } catch {
            // Said, never what was read: without it a box's barcode would fill nothing with no trace.
            NSLog("TextCapture: barcodes couldn't be looked for: %@", String(describing: type(of: error)))
        }

        let upright = [.up, .down, .upMirrored, .downMirrored].contains(way)
        let width = CGFloat(upright ? image.width : image.height)
        let height = CGFloat(upright ? image.height : image.width)
        var read = Page(bottom: top + height)
        var found: [(middle: CGFloat, line: [String: Any])] = []
        for line in text.results ?? [] {
            let weighed = line.topCandidates(Self.weighed)
            guard let said = weighed.first?.string else { continue }
            // Vision counts up from the picture's foot, in parts of it.
            let corners = [line.topLeft, line.topRight, line.bottomRight, line.bottomLeft].map {
                CGPoint(x: $0.x * width, y: top + (1 - $0.y) * height)
            }
            let row = scored([Row(text: said)], by: weighed)[0]
            found.append(((corners[0].y + corners[2].y) / 2, row.place(in: corners)))
        }
        read.lines = found.sorted { $0.middle < $1.middle }.map(\.line)
        for code in codes.results ?? [] {
            guard let value = code.payloadStringValue else { continue }
            read.barcodes.append(["value": value, "kind": barcodes[code.symbology] ?? "other"])
        }
        return read
    }

    /// Apple's own model refused or blocked most labels, so none is asked (docs/domain/scan.md).
    @objc func sortText(_ call: CAPPluginCall) {
        call.resolve(["failed": "unavailable"])
    }

    // MARK: Shared

    /// A medicine box's codes, and what the page calls each. A UPC-A comes as an EAN-13 with a 0 before it.
    private static let barcodes: [VNBarcodeSymbology: String] = [
        .ean13: "ean13", .ean8: "ean8", .upce: "upce", .dataMatrix: "dataMatrix", .code128: "code128",
        .gs1DataBar: "gs1DataBar", .gs1DataBarLimited: "gs1DataBar", .gs1DataBarExpanded: "gs1DataBar"
    ]

    /// Which phone this is and its system, for a recording's header: "iPhone17,1", "27.1".
    @MainActor private static func phone() -> [String: Any] {
        var names = utsname()
        uname(&names)
        let model = withUnsafeBytes(of: &names.machine) { String(decoding: $0.prefix { $0 != 0 }, as: UTF8.self) }
        return ["system": UIDevice.current.systemVersion, "phone": model]
    }

    /// The languages the page asks for ("en", "es"), which it takes from the person's language setting: English
    /// alone, or English and Spanish. Nothing here guesses a language; a call that names none reads English.
    private static func asked(by call: CAPPluginCall) -> [String] {
        (call.getArray("languages") as? [String]) ?? ["en"]
    }

    /// Those languages as the phone names them, in the order asked: U.S. English, and Spanish where the phone
    /// reads it.
    private static func languages(_ asked: [String], _ offered: [String]) -> [String] {
        let named = asked.compactMap { want in want == "en" ? "en-US" : offered.first { $0.hasPrefix(want) } }
        return named.isEmpty ? ["en-US"] : named
    }

    private static func level(of call: CAPPluginCall) -> VNRequestTextRecognitionLevel {
        call.getBool("fast") == true ? .fast : .accurate
    }

    private static func window(of call: CAPPluginCall) -> CGRect {
        let window = call.getObject("window") ?? [:]
        func side(_ name: String) -> CGFloat { CGFloat((window[name] as? NSNumber)?.doubleValue ?? 0) }
        return CGRect(x: side("x"), y: side("y"), width: side("width"), height: side("height"))
    }

    private static func box(_ at: CGRect) -> [String: Any] {
        ["x": at.minX, "y": at.minY, "width": at.width, "height": at.height]
    }

    private static func kind(of error: Error) -> String {
        switch error as? DataScannerViewController.ScanningUnavailable {
        case .unsupported: return "unsupported"
        case .cameraRestricted: return "cameraRestricted"
        default: return "failed"
        }
    }
}

/// TRY ONLY, dropped before this lands: what the scanner did and when, for a jam nobody can see from outside. Names
/// of steps, times and counts, never a word that was read; only in "Caretook try", in its own Documents.
@MainActor enum TrySteps {
    private static let file: FileHandle? = {
        guard Bundle.main.bundleIdentifier?.hasSuffix(".scantry") == true,
            let folder = FileManager.default.urls(for: .documentDirectory, in: .userDomainMask).first
        else { return nil }
        let path = folder.appendingPathComponent("scan-steps.log")
        // Three sittings' worth: each start of the app begins one, for a jam is often left by closing the app.
        let older = [2, 1].map { folder.appendingPathComponent("scan-steps-\($0).log") }
        try? FileManager.default.removeItem(at: older[0])
        try? FileManager.default.moveItem(at: older[1], to: older[0])
        try? FileManager.default.moveItem(at: path, to: older[1])
        try? Data().write(to: path)
        return try? FileHandle(forWritingTo: path)
    }()
    private static let clock = ContinuousClock()
    private static let began = clock.now
    private static var seen = began

    static func say(_ step: String) {
        guard let file else { return }
        let gone = (clock.now - began).components
        let line = String(format: "%8.2f ", Double(gone.seconds) + Double(gone.attoseconds) / 1e18) + step + "\n"
        try? file.write(contentsOf: Data(line.utf8))
    }

    /// That the scanner still says something, at most once a second.
    static func sees(_ count: Int) {
        guard file != nil, clock.now - seen >= .seconds(1) else { return }
        seen = clock.now
        say("sees \(count)")
    }
}

extension TextCapture: DataScannerViewControllerDelegate {
    func dataScanner(_ scanner: DataScannerViewController, didAdd _: [RecognizedItem], allItems: [RecognizedItem]) {
        changed(allItems)
    }

    func dataScanner(_ scanner: DataScannerViewController, didUpdate _: [RecognizedItem], allItems: [RecognizedItem]) {
        changed(allItems)
    }

    func dataScanner(_ scanner: DataScannerViewController, didRemove _: [RecognizedItem], allItems: [RecognizedItem]) {
        changed(allItems)
    }

    func dataScanner(
        _ scanner: DataScannerViewController,
        becameUnavailableWithError error: DataScannerViewController.ScanningUnavailable
    ) {
        host?.removeScanner()
        ended(Self.kind(of: error))
    }
}

private extension CGImagePropertyOrientation {
    init(_ orientation: UIImage.Orientation) {
        switch orientation {
        case .up: self = .up
        case .down: self = .down
        case .left: self = .left
        case .right: self = .right
        case .upMirrored: self = .upMirrored
        case .downMirrored: self = .downMirrored
        case .leftMirrored: self = .leftMirrored
        case .rightMirrored: self = .rightMirrored
        @unknown default: self = .up
        }
    }
}

/// One photo from a camera session of our own: the back camera, a photo output, the picture to show meanwhile.
/// It holds the camera only between `start` and `stop`, keeps nothing and never logs. Its work is on its own
/// queue: starting a session blocks.
final class StillTaker: NSObject, AVCapturePhotoCaptureDelegate, @unchecked Sendable {
    private let session = AVCaptureSession()
    private let output = AVCapturePhotoOutput()
    private let queue = DispatchQueue(label: "com.caretook.still")
    private var camera: AVCaptureDevice?
    /// Answers the photo being waited for, once. Only on `queue`.
    private var answer: ((Data?) -> Void)?
    /// Stopped: a start still waiting its turn on `queue` takes no camera. Only on `queue`.
    private var over = false
    /// How far the photo is turned to stand as the screen does: 90 upright.
    private let angle: CGFloat

    init(angle: CGFloat) {
        self.angle = angle
        super.init()
    }

    /// How long the camera may take over the photo itself.
    private static let limit: DispatchTimeInterval = .seconds(3)

    /// The session's picture, filling its layer. For the main thread.
    lazy var preview: AVCaptureVideoPreviewLayer = {
        let layer = AVCaptureVideoPreviewLayer(session: session)
        layer.videoGravity = .resizeAspectFill
        if let link = layer.connection { Self.turn(link, to: angle) }
        return layer
    }()

    /// The camera running, or false when the phone gives none.
    func start() async -> Bool {
        await withCheckedContinuation { said in
            queue.async {
                // The back cameras as one, where the phone has them so: held close to a small screen the wide lens
                // can't focus, and the phone then goes over to its ultra-wide by itself, the picture framed the same.
                // Named in this order on purpose; a phone with one back camera gives that one.
                guard !self.over, let camera = Self.backCamera(),
                    let input = try? AVCaptureDeviceInput(device: camera)
                else { return said.resume(returning: false) }
                self.session.beginConfiguration()
                self.session.sessionPreset = .photo
                guard self.session.canAddInput(input), self.session.canAddOutput(self.output) else {
                    self.session.commitConfiguration()
                    return said.resume(returning: false)
                }
                self.session.addInput(input)
                self.session.addOutput(self.output)
                if let link = self.output.connection(with: .video) { Self.turn(link, to: self.angle) }
                if let link = self.preview.connection { Self.turn(link, to: self.angle) }
                self.session.commitConfiguration()
                self.zoomToWide(camera)
                self.camera = camera
                guard !self.over else { return said.resume(returning: false) }
                self.session.startRunning()
                // The scanner may not have let the camera go yet: once more, a moment later.
                if !self.session.isRunning, !self.over {
                    Thread.sleep(forTimeInterval: 0.3)
                    self.session.startRunning()
                }
                // Starting may choose the camera's format anew: the zoom is said again.
                self.zoomToWide(camera)
                said.resume(returning: self.session.isRunning)
            }
        }
    }

    /// Cameras as one start at their widest lens: the wide lens's own view, which the live view showed, is the
    /// first step up.
    private func zoomToWide(_ camera: AVCaptureDevice) {
        guard let wide = camera.virtualDeviceSwitchOverVideoZoomFactors.first,
            (try? camera.lockForConfiguration()) != nil
        else { return }
        camera.videoZoomFactor = CGFloat(truncating: wide)
        camera.unlockForConfiguration()
    }

    private static func turn(_ link: AVCaptureConnection, to angle: CGFloat) {
        if #available(iOS 17, *) {
            if link.isVideoRotationAngleSupported(angle) { link.videoRotationAngle = angle }
        } else if link.isVideoOrientationSupported {
            switch angle {
            case 0: link.videoOrientation = .landscapeRight
            case 180: link.videoOrientation = .landscapeLeft
            case 270: link.videoOrientation = .portraitUpsideDown
            default: link.videoOrientation = .portrait
            }
        }
    }

    /// The phone's light on for this photo, where the camera has one: it goes out with the session.
    func light() async {
        await withCheckedContinuation { (said: CheckedContinuation<Void, Never>) in
            queue.async {
                defer { said.resume() }
                guard !self.over, let camera = self.camera, camera.hasTorch, camera.isTorchModeSupported(.on),
                    (try? camera.lockForConfiguration()) != nil
                else { return }
                camera.torchMode = .on
                camera.unlockForConfiguration()
            }
        }
    }

    /// Waits until the camera's focus and light have settled: a session just started is dark and soft. At least
    /// 0.3 s, at most 1.5 s.
    func settled() async {
        try? await Task.sleep(for: .milliseconds(300))
        for _ in 0..<12 {
            guard let camera, camera.isAdjustingFocus || camera.isAdjustingExposure else { return }
            try? await Task.sleep(for: .milliseconds(100))
        }
    }

    /// The back cameras as one, where the phone has them so, else its one back camera.
    private static func backCamera() -> AVCaptureDevice? {
        let kinds: [AVCaptureDevice.DeviceType] = [
            .builtInTripleCamera, .builtInDualWideCamera, .builtInWideAngleCamera
        ]
        return AVCaptureDevice.DiscoverySession(deviceTypes: kinds, mediaType: .video, position: .back).devices.first
    }

    /// What a camera's lens is doing, nothing of what it sees: the lens in use, whether it is still focusing, its
    /// zoom and where its focus stands (0 nearest, 100 farthest), both in hundredths.
    private static func state(of camera: AVCaptureDevice) -> [String: Any] {
        let lens: String
        switch (camera.activePrimaryConstituent ?? camera).deviceType {
        case .builtInWideAngleCamera: lens = "wide"
        case .builtInUltraWideCamera: lens = "ultraWide"
        case .builtInTelephotoCamera: lens = "tele"
        default: lens = "other"
        }
        return [
            "lens": lens, "focusing": camera.isAdjustingFocus,
            "zoom": Int((camera.videoZoomFactor * 100).rounded()),
            "focus": Int((camera.lensPosition * 100).rounded())
        ]
    }

    /// The same of the phone's back camera while another has it (the text scanner): it tells the truth only if
    /// the scanner uses that same camera, which is not known; the try's log is read with that in mind.
    static func look() -> [String: Any] {
        backCamera().map(state(of:)) ?? [:]
    }

    /// Of our own session's camera.
    func said() -> [String: Any] {
        camera.map(Self.state(of:)) ?? [:]
    }

    /// The photo's bytes, or nil when the camera gave none in time.
    func take() async -> Data? {
        await withCheckedContinuation { said in
            queue.async {
                // A session an interruption stopped has no camera to ask: asking would be the app's end.
                guard !self.over, self.session.isRunning, let link = self.output.connection(with: .video),
                    link.isActive, link.isEnabled
                else { return said.resume(returning: nil) }
                self.answer = { said.resume(returning: $0) }
                self.output.capturePhoto(with: AVCapturePhotoSettings(), delegate: self)
                self.queue.asyncAfter(deadline: .now() + Self.limit) { [weak self] in self?.end(nil) }
            }
        }
    }

    func stop() async {
        await withCheckedContinuation { (said: CheckedContinuation<Void, Never>) in
            queue.async {
                self.over = true
                self.end(nil)
                if self.session.isRunning { self.session.stopRunning() }
                said.resume()
            }
        }
    }

    /// On `queue`: the first answer is the one given.
    private func end(_ data: Data?) {
        let answer = self.answer
        self.answer = nil
        answer?(data)
    }

    func photoOutput(_ output: AVCapturePhotoOutput, didFinishProcessingPhoto photo: AVCapturePhoto, error: Error?) {
        let data = error == nil ? photo.fileDataRepresentation() : nil
        queue.async { self.end(data) }
    }

    /// A capture that ended in an error alone is answered at once, not at the limit.
    func photoOutput(
        _ output: AVCapturePhotoOutput, didFinishCaptureFor resolvedSettings: AVCaptureResolvedPhotoSettings,
        error: Error?
    ) {
        if error != nil { queue.async { self.end(nil) } }
    }
}
