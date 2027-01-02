import AVFoundation
import Capacitor
import PDFKit
import UIKit
import Vision
import VisionKit

/// Reads printed text for the page (app/lib/native/textCapture.ts): Apple's live scanner, a photo, a PDF. It
/// knows nothing of what is read for. It never logs what it reads (a test build notes its camera's troubles,
/// `CameraLog`), and a failure answers its kind only: a message could hold what was read.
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
        CAPPluginMethod(name: "stopPdf", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "sortText", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "light", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "settle", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "lastLook", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "noteFacts", returnType: CAPPluginReturnPromise)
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
    /// The scan is held: a scanner still on its way to running waits for `resume`.
    @MainActor private var holding = false
    /// A still is being taken: a second tap meanwhile is answered at once, with no second camera.
    @MainActor private var shooting = false
    /// Our own session while it has, or may still take, the camera: a scan that starts meanwhile ends it first.
    @MainActor private var taking: StillTaker?
    /// The cameras let go that the phone may not have back yet.
    @MainActor private let returns = CameraReturns()
    /// Each item's printed rows, kept while it says the same.
    @MainActor private var rowsRead: [UUID: (said: String, rows: [Row]?)] = [:]

    /// The page's own loads, watched: a page that loads anew has no scan.
    private var pageLoads: NSKeyValueObservation?

    /// A page that died mid-scan (the phone took its memory, or it was reloaded) ran no stop, and its camera would run
    /// on under the next page. The scan there is ends as that page starts to load.
    override public func load() {
        pageLoads = bridge?.webView?.observe(\.isLoading, options: [.new]) { [weak self] _, change in
            guard change.newValue == true else { return }
            Task { @MainActor in self?.close() }
        }
    }

    @objc func available(_ call: CAPPluginCall) {
        Task { @MainActor in
            var answer = Self.phone()
            answer["camera"] = DataScannerViewController.isSupported
            answer["model"] = false
            call.resolve(answer)
        }
    }

    // MARK: The light

    /// The camera whose light is on. Every way the scanner loses its camera puts it out (`dim`).
    @MainActor private var lit: AVCaptureDevice?
    /// The person wants the light: it comes back with the next camera of the same scan (`relight`), until they tap it
    /// off or the scanner closes (`lightOut`).
    @MainActor private var wantsLight = false
    /// Nobody chose the light, so it comes on only where it is dark: weighed once a scan, before it is on (`weigh`),
    /// for with it on the picture is bright and a second look would put it out again. False once weighed, or tapped.
    @MainActor private var onlyIfDark = false
    /// Darker than this is dark for this scan, in `LightGauge`'s brightness: the page says it (`scanLight.ts`).
    @MainActor private var darkBelow: Float = 0
    /// The readings the light came on over, which count for nothing until a second is over.
    @MainActor private var litWords = LitWords<UUID>()
    /// The last look at how dark it was, for `lastLook`.
    @MainActor private var looked: [String: Any] = [:]
    /// When the light last came on: the camera takes a moment to expose for it (`settle`).
    @MainActor private var litSince: ContinuousClock.Instant?
    /// No scan has begun by this light yet: the words in view may still be the dark picture's (`settle`).
    @MainActor private var newlyLit = false
    /// How many asks for the light still wait for the camera's answer: until then `lit` is only a hope.
    @MainActor private var shining = 0
    /// The light was wanted as the scan came to rest, which put it out: "Keep scanning" brings it back.
    @MainActor private var wantedAtRest = false
    /// "Keep scanning" waits for its light: nothing is sent, for what is in view was read in the dark. The one that
    /// waits, so an older one never ends a newer one's wait.
    @MainActor private var awaitsLight: UUID?
    /// Rises with each `settle`: the last one asked is the one that waits.
    @MainActor private var settles = 0
    private static let lightQueue = DispatchQueue(label: "com.caretook.light")

    /// The phone's own light, on or off, beside the scan: nothing here stops or starts the scanner. Answers whether
    /// it is on. "light" tells the page when it went on or out by itself.
    @objc func light(_ call: CAPPluginCall) {
        let on = call.getBool("on") == true
        Task { @MainActor in
            guard on else {
                self.lightOut()
                return call.resolve(["on": false])
            }
            // A tap wins over what was or would be weighed. One that comes while no light can be had (a photo is being
            // taken) is kept: the light comes with the `relight` at its end, which tells the page.
            self.onlyIfDark = false
            self.wantsLight = true
            guard let scanner = self.scanner, scanner.isScanning, !self.shooting else {
                return call.resolve(["on": false])
            }
            call.resolve(["on": await self.shine(scanner)])
        }
    }

    /// How dark the last scan was found, for the setting to say beside its slider: in a try alone (`keepWeighed`), and
    /// nothing in any other build.
    @objc func lastLook(_ call: CAPPluginCall) {
        Task { @MainActor in call.resolve(self.looked) }
    }

    /// Settles the light before a scan begins, and answers once it is: at the scanner's first word, or 1.5 seconds on.
    /// `darkBelow`: nobody chose it, so it comes on only where it is darker than that (`weigh`). One on already stays as
    /// it is. It always answers, with the light or without: the page reads nothing until then.
    @objc func settle(_ call: CAPPluginCall) {
        let light = call.getBool("light") == true
        let below = call.getFloat("darkBelow")
        let ifDark = below != nil
        Task { @MainActor in
            if let below { self.darkBelow = below }
            self.looked = [:]
            self.settles += 1
            let (mine, scan) = (self.settles, self.turn)
            if !light {
                self.lightOut()
                #if LABEL_CHECK
                if let scanner = self.scanner {
                    Task { @MainActor in
                        await self.underWay(scanner)
                        self.tellChosen(scanner)
                    }
                }
                #endif
            } else if self.lit == nil, !self.wantsLight {
                // Decided (B-4681): a light that is on stays on through Start over and "Done, scan another" in mid-scan.
                // With it on nobody can tell how dark it is, and putting it out to look would blink and hold back every
                // next bottle. One a scan's end put out is weighed anew here.
                // One wanted already is on its way back to another camera of this scan (`relight`): never weighed anew.
                self.wantsLight = !ifDark
                self.onlyIfDark = ifDark
            }
            let last = ContinuousClock.now + .seconds(6)
            while self.shining > 0 || ((self.wantsLight || self.onlyIfDark) && self.lit == nil),
                mine == self.settles, scan == self.turn, ContinuousClock.now < last {
                // A tap's ask is on its way. Or its camera is taken for a photo, or changes hands: the next one is asked.
                guard self.shining == 0, !self.shooting, let scanner = self.scanner, scanner.isScanning else {
                    try? await Task.sleep(for: .milliseconds(100))
                    continue
                }
                await self.bring(scanner)
            }
            await self.seenByLight(scan)
            call.resolve(["on": self.lit != nil])
            // The page dropped what it was told before this: what is in view now is said again, after the answer.
            if light, mine == self.settles, scan == self.turn { self.send() }
        }
    }

    /// "Keep scanning" with the light its rest put out: back first, and only then what is in view is said, once.
    /// Until it returns the page reads and times nothing. `started`: the camera only just runs, so the light waits for
    /// it (`bring`), and so it does on a scanner that takes this one's place meanwhile (after a photo, after a
    /// silence): the wait goes on with that one. A newer hold or scan ends it, and what is in view is then theirs to say.
    @MainActor private func lightAgain(_ scanner: DataScannerViewController, started: Bool = false) async {
        let (mine, scan) = (UUID(), turn)
        awaitsLight = mine
        var lighted = started ? nil : scanner
        // After the third round, or 15 seconds in all, the scan reads on by whatever light there is: another photo, or
        // one more fresh scanner, holds the page no longer. A photo at its slowest, every stage at its limit, takes
        // about 13. The time is one for all the rounds, and for each wait in them: photo after photo can't draw a single
        // wait out, and a light that comes later still comes, with nothing held for it.
        let last = ContinuousClock.now + .seconds(15)
        for _ in 0..<3 {
            // The camera is a photo's meanwhile, whose end brings the light too.
            while shooting, awaitsLight == mine, ContinuousClock.now < last {
                try? await Task.sleep(for: .milliseconds(50))
            }
            guard awaitsLight == mine, ContinuousClock.now < last, let now = self.scanner else { break }
            if now !== lighted {
                lighted = now
                await Self.within(last - .now, else: ()) { await self.bring(now) }
            } else if lit == nil, wantsLight {
                await Self.within(last - .now, else: ()) { await self.shineAgain(now) }
            }
            while shining > 0, awaitsLight == mine, ContinuousClock.now < last {
                try? await Task.sleep(for: .milliseconds(50))
            }
            guard awaitsLight == mine else { return }
            await Self.within(last - .now, else: ()) { await self.seenByLight(scan) }
            if !shooting, self.scanner === lighted { break }
        }
        guard awaitsLight == mine else { return }
        awaitsLight = nil
        gate.drop()
        send()
    }

    /// What is read is the lit picture: waits until the camera has exposed for a light just come on, and what was in
    /// view until then counts again only as it is read anew. At once with no light.
    @MainActor private func seenByLight(_ scan: Int) async {
        while lit != nil, scan == turn, let since = litSince {
            let on = ContinuousClock.now - since
            let adjusting = scanner.flatMap(Self.ownCamera(of:))?.isAdjustingExposure == true
            if on >= .milliseconds(600) || (on >= .milliseconds(200) && !adjusting) { break }
            try? await Task.sleep(for: .milliseconds(50))
        }
        // The words in view until now are the dark picture's: each counts again once the scanner reads it anew.
        guard newlyLit, lit != nil, scan == turn else { return }
        newlyLit = false
        let until = (litSince ?? .now) + .seconds(1)
        litWords.lightCame(over: current.compactMap(Self.reading), until: until)
        // A label held still may never be read anew: what is in view then is told once the time is up.
        Task { @MainActor in
            try? await Task.sleep(until: until, clock: .continuous)
            if scan == turn, !holding { gate.changed() }
        }
        for _ in 0..<8 where !worded && lit != nil && scan == turn {
            try? await Task.sleep(for: .milliseconds(50))
        }
    }

    /// The reading a word in view comes from. The item itself keeps its id as the camera moves, with the same reading.
    /// A barcode is no word.
    private static func reading(_ item: RecognizedItem) -> UUID? {
        if case .text(let text) = item { text.observation.uuid } else { nil }
    }

    /// A word is in view, seen by the light there is.
    @MainActor private var worded: Bool { current.contains { Self.reading($0) != nil && counts($0) } }

    @MainActor private func counts(_ item: RecognizedItem) -> Bool {
        Self.reading(item).map { litWords.counts($0, at: .now) } ?? true
    }

    /// The light of the camera this scanner has, on. False when it has none, or it was put out meanwhile.
    @MainActor private func shine(_ scanner: DataScannerViewController) async -> Bool {
        guard let camera = Self.camera(of: scanner), camera.hasTorch, camera.isTorchAvailable else {
            lightOut()
            return false
        }
        // Before it is waited for: a stop that comes meanwhile puts it out after it.
        lit = camera
        shining += 1
        defer { shining -= 1 }
        let went = await Self.within(.seconds(2), else: false) { await Self.torch(camera, on: true) }
        guard lit === camera else { return false }
        if went { (litSince, newlyLit) = (.now, true) } else { lightOut() }
        return went
    }

    /// `shine`, and the page hears it is on, however late it comes.
    @MainActor private func shineAgain(_ scanner: DataScannerViewController) async {
        if await shine(scanner) { notifyListeners("light", data: ["on": true]) }
    }

    /// The light of this same scan, on the camera of a scanner that took another's place: after a photo, after a
    /// silence, after a rest. The page hears it is on, and starts nothing over for it.
    @MainActor private func relight(_ scanner: DataScannerViewController) {
        Task { @MainActor in await bring(scanner) }
    }

    /// The light that is wanted, on this scanner's camera. Never before the camera runs, where others saw it stop the
    /// picture: at the scanner's first word, or 1.5 seconds on, for in the dark no word may come. One nobody chose is
    /// weighed first (`weigh`). A camera may still drop it, so it looks once more.
    @MainActor private func bring(_ scanner: DataScannerViewController) async {
        guard wantsLight || onlyIfDark else { return }
        await underWay(scanner)
        guard wantsLight || onlyIfDark, lit == nil, !shooting, self.scanner === scanner else { return }
        guard scanner.isScanning else { return lightOut() }
        // Said to be dark, it is looked at for half a second more: one look that says otherwise is enough (`isDark`).
        // Where it is bright nothing waits.
        var looks = [Self.brightness(before: scanner)]
        while onlyIfDark, LightGauge.isDark(looks, below: darkBelow), looks.count < 6 {
            try? await Task.sleep(for: .milliseconds(100))
            guard wantsLight || onlyIfDark, lit == nil, !shooting, self.scanner === scanner else { return }
            looks.append(Self.brightness(before: scanner))
        }
        weigh(scanner, looks)
        guard wantsLight, await shine(scanner) else {
            if looked["on"] != nil { looked["on"] = false }
            return
        }
        notifyListeners("light", data: ["on": true])
        Task { @MainActor in
            try? await Task.sleep(for: .seconds(1))
            guard let camera = lit, !camera.isTorchActive, self.scanner === scanner else { return }
            _ = await shine(scanner)
        }
    }

    /// The scanner's first word, or 1.5 seconds, and where the light is to be weighed, half a second more at most for
    /// the camera to settle on how bright it is. With words in view already there is none to wait for.
    @MainActor private func underWay(_ scanner: DataScannerViewController) async {
        if !worded {
            try? await Task.sleep(for: .milliseconds(400))
            for _ in 0..<11 where !worded { try? await Task.sleep(for: .milliseconds(100)) }
        }
        for _ in 0..<5 where onlyIfDark && Self.ownCamera(of: scanner)?.isAdjustingExposure == true {
            try? await Task.sleep(for: .milliseconds(100))
        }
    }

    /// Settles a light nobody chose, by how dark the scanner's camera finds it (`LightGauge`): wanted where it is
    /// dark. Where the camera can't say it is wanted too, on purpose (B-4658): a dark scan with no light reads nothing, and that is
    /// how it was before it was weighed. Not wanted, the page is told it is off.
    @MainActor private func weigh(_ scanner: DataScannerViewController, _ looks: [Float?]) {
        guard onlyIfDark else {
            #if LABEL_CHECK
            tellChosen(scanner)
            #endif
            return
        }
        onlyIfDark = false
        wantsLight = LightGauge.isDark(looks, below: darkBelow)
        #if LABEL_CHECK
        tellWeighed(looks.compactMap { $0 }.max())
        #elseif DEBUG
        keepWeighed(looks.compactMap { $0 }.max())
        #endif
        if !wantsLight { notifyListeners("light", data: ["on": false]) }
    }

    #if DEBUG && !LABEL_CHECK
    /// A try's own note of how dark it was found, so a remark on the light comes with its number (`lastLook`): the last
    /// one alone, in memory, sent nowhere.
    @MainActor private func keepWeighed(_ seen: Float?) {
        looked = ["on": wantsLight]
        if let seen { looked["seen"] = Double(seen) }
    }
    #endif

    #if LABEL_CHECK
    /// The reading of a scan whose light was chosen, on or off, which it settles nothing for. None with the light on.
    @MainActor private func tellChosen(_ scanner: DataScannerViewController) {
        guard lit == nil, host?.scanner === scanner else { return }
        tellWeighed(Self.brightness(before: scanner))
    }

    /// How dark it was found, told to the label check's recorder by an event of its own that no screen of the app
    /// hears. No build draws it.
    @MainActor private func tellWeighed(_ seen: Float?) {
        var said: [String: Any] = ["darkBelow": Double(darkBelow), "on": wantsLight]
        if let seen, seen.isFinite { said["seen"] = Double(seen) }
        notifyListeners("weighed", data: said)
    }
    #endif

    /// How bright it is before the scanner's camera now, as `LightGauge` counts it. Nil when it can't say.
    @MainActor private static func brightness(before scanner: DataScannerViewController) -> Float? {
        guard let camera = ownCamera(of: scanner) else { return nil }
        return LightGauge.brightness(
            seconds: camera.exposureDuration.seconds, iso: camera.iso, lens: camera.lensAperture,
            offset: camera.exposureTargetOffset)
    }

    /// The light out while the scan is without a camera; the person still wants it.
    @MainActor private func dim() {
        guard let camera = lit else { return }
        lit = nil
        Task { _ = await Self.torch(camera, on: false) }
    }

    /// The light out for good: tapped off, not to be had, or the scan is over.
    @MainActor private func lightOut() {
        let was = wantsLight || lit != nil
        wantsLight = false
        onlyIfDark = false
        dim()
        if was { notifyListeners("light", data: ["on": false]) }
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

    @MainActor private static func session(in layer: CALayer) -> AVCaptureSession? { layer.cameraPreview?.session }

    /// The camera the scanner itself has. Any other camera's light stops the scanner's picture, developers say
    /// (developer.apple.com/forums/thread/717017), so it is asked of the scanner's own session where that is found.
    @MainActor private static func camera(of scanner: DataScannerViewController) -> AVCaptureDevice? {
        if let own = ownCamera(of: scanner) { return own }
        if #available(iOS 17, *), let preferred = AVCaptureDevice.userPreferredCamera, preferred.position == .back {
            return preferred
        }
        return AVCaptureDevice.default(for: .video)
    }

    /// The camera in the scanner's own session, or nil when it isn't found there.
    @MainActor private static func ownCamera(of scanner: DataScannerViewController) -> AVCaptureDevice? {
        let inputs = session(in: scanner.view.layer)?.inputs ?? []
        return inputs.compactMap { ($0 as? AVCaptureDeviceInput)?.device }.first { $0.hasTorch }
    }

    // MARK: The live scanner

    /// Answers `ok` once the camera runs, or `failed` with the kind.
    @objc func start(_ call: CAPPluginCall) {
        let window = Self.window(of: call)
        let quality: DataScannerViewController.QualityLevel = call.getBool("fast") == true ? .fast : .accurate
        let asked = Self.asked(by: call)
        Task { @MainActor in
            let fail: @MainActor (String) -> Void = { why in
                call.resolve(["failed": why])
            }
            self.turn += 1
            let mine = self.turn
            self.renewing = false
            self.holding = false
            self.wantedAtRest = false
            self.lightOut()
            self.forget()
            guard DataScannerViewController.isSupported, let host = self.host else {
                return fail("unsupported")
            }
            #if DEBUG
            CameraLog.listening
            #endif
            // Before anything is waited for: a `place` that comes meanwhile is the newer word, and stays.
            host.place(in: window)
            guard await AVCaptureDevice.requestAccess(for: .video) else {
                let restricted = AVCaptureDevice.authorizationStatus(for: .video) == .restricted
                return fail(restricted ? "cameraRestricted" : "cameraDenied")
            }
            guard mine == self.turn else { return fail("stopped") }
            // A still's own camera from the scan before (the phone was locked mid-shot): it ends first, or the
            // two would hold one camera.
            if let taking = self.taking { self.returns.giveBack { await taking.stop() } }
            if self.returns.out > 0 {
                _ = await self.returns.allBack(within: .seconds(3))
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
            self.pulse = ScanPulse(at: .now)
            CameraLog.note("start", ["cameras": self.returns.out])
            self.watch(scanner)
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

    /// What the page made of a facts panel, for a test build's log: these counts, whole numbers, and nothing else of it.
    @objc func noteFacts(_ call: CAPPluginCall) {
        let keys = ["step", "known", "front", "kind", "looks", "ms", "printed", "named", "told",
            "head", "end", "inside", "still", "shots", "photo"]
        let counts = keys.reduce(into: [String: Int]()) { $0[$1] = call.getInt($1) }
        CameraLog.note("facts", counts)
        call.resolve()
    }

    @objc func openSettings(_ call: CAPPluginCall) {
        Task { @MainActor in
            if let page = URL(string: UIApplication.openSettingsURLString) { await UIApplication.shared.open(page) }
            call.resolve()
        }
    }

    /// One short buzz, for a person whose eyes are on the bottle; for a `kind` of "light", a single light tap.
    @objc func buzz(_ call: CAPPluginCall) {
        let light = call.getString("kind") == "light"
        Task { @MainActor in
            if light {
                UIImpactFeedbackGenerator(style: .light).impactOccurred()
                return call.resolve()
            }
            // The double tap of "done": a single light one was missed in a hand that is turning a bottle.
            UINotificationFeedbackGenerator().notificationOccurred(.success)
            call.resolve()
        }
    }

    /// The scan said to stop: nothing more is sent, and the light goes out, which is no choice of the person's. The
    /// scanner itself runs on, so going on is no new start of the camera, with its seconds of silence; the page dims
    /// the picture.
    @objc func hold(_ call: CAPPluginCall) {
        Task { @MainActor in
            self.holding = true
            self.awaitsLight = nil
            self.gate.drop()
            self.wantedAtRest = self.wantsLight
            self.lightOut()
            call.resolve()
        }
    }

    /// On with a scan that was held. `light`: it is the same scan that goes on, so a light the rest put out comes
    /// back, and it answers once what is in view by it was said; without it the next scan begins, whose light is
    /// settled anew (`settle`).
    @objc func resume(_ call: CAPPluginCall) {
        let light = call.getBool("light") == true
        Task { @MainActor in
            self.holding = false
            self.awaitsLight = nil
            let again = light && self.wantedAtRest
            self.wantedAtRest = false
            // Stopped meanwhile, on purpose: a hand-over lets go of a hold as its screen closes, and nothing failed.
            guard self.way != nil else { return call.resolve() }
            // A fresh one is on its way, which says what it sees, by the light, once it runs.
            if self.renewing {
                if again { self.wantsLight = true }
                return call.resolve()
            }
            // A scanner already gone can't start: that is told as a failure too, not left unsaid.
            guard let scanner = self.scanner else {
                self.ended("failed")
                return call.resolve()
            }
            if again { self.wantsLight = true }
            // It ran all along: what is in view now is said at once, nothing too, so the page never waits on a change.
            if scanner.isScanning {
                self.pulse.goesOn(
                    at: .now, for: self.current.isEmpty ? ScanPulse.firstSilence : ScanPulse.stillSilence)
                // But not what was read in the dark while it rested: that waits for the light, had or not.
                if again { await self.lightAgain(scanner) } else { self.send() }
                return call.resolve()
            }
            // It stopped by itself: it starts as a scan does. One that won't start again reads nothing: the page is
            // told, as Android's is, and never waits on a picture that stands still (B-3672).
            self.forget()
            self.dim()
            do {
                try scanner.startScanning()
                self.pulse.goesOn(at: .now, for: ScanPulse.silence)
                if again { await self.lightAgain(scanner, started: true) } else { self.send() }
            } catch {
                self.host?.removeScanner()
                self.ended("failed")
            }
            call.resolve()
        }
    }

    /// A scanner whose place another camera takes: it says no more and gives its camera back. One that is stuck
    /// may keep its session running past its own stop, and the next picture would stay black: stopped by hand then,
    /// and remembered while it hasn't (`returns`).
    /// Answers whether the camera is back `within` that time.
    @MainActor @discardableResult private func letGo(
        _ scanner: DataScannerViewController?, within limit: Duration = .seconds(1)
    ) async -> Bool {
        guard let scanner else { return true }
        let session = Self.session(in: scanner.view.layer)
        scanner.delegate = nil
        scanner.stopScanning()
        guard let session else {
            // Nothing tells that it stopped: a moment for it, and a word for the log.
            CameraLog.note("noSession")
            try? await Task.sleep(for: .milliseconds(300))
            return await returns.allBack(within: limit)
        }
        let kept = Kept(session: session)
        returns.giveBack { await kept.stop() }
        return await returns.allBack(within: limit)
    }

    /// A scanner's session, stopped off the main thread: it may keep whoever asks waiting.
    private struct Kept: @unchecked Sendable {
        /// Not the light's: one that never stops would keep every light after it waiting too.
        private static let queue = DispatchQueue(label: "com.caretook.let-go", attributes: .concurrent)
        let session: AVCaptureSession
        func stop() async {
            await withCheckedContinuation { said in
                Self.queue.async {
                    if session.isRunning { session.stopRunning() }
                    said.resume()
                }
            }
        }
    }

    /// The scanner's picture, as far as it can be seen from outside. A session that doesn't run, or that the phone
    /// interrupted (another camera session of ours counts as one), shows nothing, however the scanner says it scans.
    /// One whose picture stands is `none` only where this phone's scanners have said before that theirs moves.
    @MainActor private func picture(of scanner: DataScannerViewController) -> ScanPulse.Picture {
        guard scanner.isScanning else { return .none }
        guard let layer = scanner.view.layer.cameraPreview, let session = layer.session else { return .unknown }
        guard session.isRunning, !session.isInterrupted else { return .none }
        if layer.isPreviewing {
            saysItMoves = true
            return .moving
        }
        return saysItMoves ? .none : .unknown
    }
    @MainActor private var saysItMoves = false

    /// A fresh scanner is on its way, and the one before it is gone.
    @MainActor private var renewing = false

    /// A new scanner in the place of the one on show, by the same way as a scan closed and opened again, which brought
    /// the picture back where one laid over the other didn't (B-4491): the old one gone first, every camera back, and
    /// only then the next, made as the first was, and run.
    @MainActor private func runFresh(
        in host: CaptureHostController, _ way: (quality: DataScannerViewController.QualityLevel, languages: [String])
    ) async {
        let mine = turn
        dim()
        renewing = true
        defer { if mine == turn { renewing = false } }
        await letGo(host.scanner)
        // A photo asked for meanwhile puts up a fresh scanner of its own.
        guard mine == turn, !shooting else { return }
        host.clearScanner()
        // One camera, one user: started while another still has it, this one would be as black as the last.
        _ = await returns.allBack(within: .seconds(3))
        guard mine == turn else { return }
        // What the last one had in view is no part of what this one sees.
        forget(replaced: true)
        let scanner = newScanner(way.quality, way.languages)
        host.show(scanner)
        if (try? scanner.startScanning()) == nil {
            // A view only just added may not be ready: once more, a moment later, as at the start.
            try? await Task.sleep(for: .milliseconds(300))
            guard mine == turn, self.scanner === scanner else { return }
            if (try? scanner.startScanning()) == nil {
                host.removeScanner()
                return ended("failed")
            }
        }
        pulse.replaced(at: .now)
        CameraLog.note("fresh", ["cameras": returns.out])
        watch(scanner)
        relight(scanner)
        send()
    }

    /// Whether the scanner on show is alive, for as long as it is there (`watch`).
    @MainActor private var pulse = ScanPulse(at: .now)

    /// Never a black picture that says nothing: a silent scanner gets a fresh one in its place, and where that one
    /// gives no sign of life either the page is told, which says so with the way to start it again.
    @MainActor private func watch(_ scanner: DataScannerViewController) {
        let mine = turn
        Task { @MainActor in
            while true {
                try? await Task.sleep(for: .milliseconds(250))
                guard mine == turn, self.scanner === scanner else { return }
                // Nobody waits on it, or a photo has the camera (ours, or the phone's own camera screen over the page).
                let resting = holding || shooting || host?.presentedViewController != nil
                    || host?.web.presentedViewController != nil
                let picture = picture(of: scanner)
                let next = pulse.look(at: .now, picture, resting: resting)
                if next == .wait { continue }
                CameraLog.note(
                    "silent", ["picture": picture.rawValue, "over": next == .over, "afterPhoto": pulse.inDoubt])
                if next == .fresh, let host, host.scanner === scanner, let way {
                    return await runFresh(in: host, way)
                }
                host?.removeScanner()
                return ended("failed")
            }
        }
    }

    @objc func stop(_ call: CAPPluginCall) {
        Task { @MainActor in
            self.close()
            call.resolve()
        }
    }

    /// The scan over, and its camera let go.
    @MainActor private func close() {
        turn += 1
        renewing = false
        wantedAtRest = false
        lightOut()
        way = nil
        forget()
        host?.removeScanner()
    }

    /// One still of what the live view shows, as a JPEG (base64) with its size in pixels as it stands upright: the
    /// page draws over the live view, so a photo taken here is aimed by what the page shows. In memory only,
    /// handed to the page and dropped.
    ///
    /// The scanner's own `capturePhoto()` is never asked, for anything: it may never answer, over a device held close
    /// (B-4037) and over a supplement's list (B-4491), and then keeps the camera until the phone resets it, so that no
    /// camera after it starts either. The scanner stops first, its camera really back, and a session of our own takes
    /// the photo with its picture shown in the scanner's place (`StillTaker`: the photo output every camera app uses);
    /// a fresh scanner starts, made as the first was, whether or not a photo came. Each stage ends by itself, so this
    /// always answers. `failed`: `none` when no scan runs, `camera` when the scanner kept its camera, or our session
    /// would not start, or not show the live view's picture, `failed` when it gave no photo: a kind, never an error's
    /// words. `times`: the milliseconds from the call to each stage's end (`stopped`: the scanner; then `started`,
    /// `settled`, `taken`, `released`, `back`). `camera`: our session's lens, whether it was still focusing, its zoom,
    /// its focus place and our light's strength in hundredths, and `why` it gave no photo, a kind; `before`: the same as
    /// the tap came.
    /// `words` asks for a photo of print: one with no words in it is taken once more, closer up where the phone can.
    /// `near`: the lens stood at its nearest, so the thing was closer than it can see sharply.
    /// One whose focus, or whose light with ours on, never came to rest is taken once more too, our light out: print on
    /// a shiny box may be lost in it. Of two the one with more words stands. `itself`: nobody
    /// tapped for it, for the log alone. The camera is waited for and never obeyed: its light may say for ever that it
    /// isn't at rest (B-5788), so a photo is always taken, and judged by what it shows.
    /// The page is told (`shot`) as the photo is in hand, before the scanner is back: its count ends there.
    @objc func photo(_ call: CAPPluginCall) {
        let words = call.getBool("words") ?? false
        let itself = call.getBool("itself") ?? false
        Task { @MainActor in
            // One the page dropped unread is not the next picture's.
            CameraLog.shot = nil
            let (photo, said) = await self.shoot(words: words, itself: itself)
            guard let photo else { return call.resolve(said) }
            guard let jpeg = photo.jpegData(compressionQuality: 0.9) else {
                return call.resolve(said.merging(["failed": "failed"]) { _, new in new })
            }
            if words { CameraLog.shot = jpeg }
            call.resolve(said.merging([
                "data": jpeg.base64EncodedString(),
                "width": Int((photo.size.width * photo.scale).rounded()),
                "height": Int((photo.size.height * photo.scale).rounded())
            ]) { _, new in new })
        }
    }

    /// `photo`'s work: the still, or nil with why in `said`.
    @MainActor func shoot(words: Bool = false, itself: Bool = false) async -> (photo: UIImage?, said: [String: Any]) {
        let clock = ContinuousClock()
        let began = clock.now
        let passed: () -> Int = {
            let gone = (clock.now - began).components
            return Int(gone.seconds) * 1000 + Int(gone.attoseconds / 1_000_000_000_000_000)
        }
        guard let way = self.way else { return (nil, ["failed": "none"]) }
        // No scanner just now, in a scan that runs: a fresh one is on its way, and the next tap has it. None on its
        // way: the scan ended by itself.
        guard let host = self.host, host.scanner != nil, !self.shooting else {
            return (nil, ["failed": self.renewing || self.shooting ? "failed" : "none"])
        }
        self.shooting = true
        defer {
            self.shooting = false
            // The light back on the scanner there is now, and one tapped, or due, while the photo was taken.
            if self.lit == nil, let scanner = self.scanner { self.relight(scanner) }
        }
        let mine = self.turn
        var times: [String: Int] = [:]
        // As the tap comes, while the scanner has the camera: what the lens is doing (see `StillTaker.look`).
        let before = StillTaker.look()
        // At the tap, so that a photo that never ends leaves a line too.
        CameraLog.note("tap", ["before": before, "itself": itself, "resting": self.holding, "lit": self.lit != nil])
        // From the tap until the scanner is back nothing moves on the screen (`holdFrame`).
        host.holdFrame()
        // One camera, one user: the scanner lets it go first, and says no more (a camera it lost would
        // otherwise end the scan under the photo).
        self.gate.drop()
        // The photo is lit as the scan would be: weighed now, if it wasn't yet.
        if let scanner = host.scanner { self.weigh(scanner, [Self.brightness(before: scanner)]) }
        let free = await self.letGo(host.scanner, within: .seconds(2))
        times["stopped"] = passed()
        // Stopped or left while the camera was let go: nothing takes it again.
        guard mine == self.turn else {
            host.dropFrame()
            return (nil, ["failed": "failed", "times": times, "before": before])
        }
        self.dim()
        // The app may lie on its side: the photo and the picture shown stand as the screen does.
        let angle: CGFloat
        switch host.view.window?.windowScene?.interfaceOrientation {
        case .landscapeRight: angle = 0
        case .landscapeLeft: angle = 180
        case .portraitUpsideDown: angle = 270
        default: angle = 90
        }
        let taker = StillTaker(angle: angle)
        // A scanner that won't stop still has the camera: a second session over it gets none, and may jam both.
        self.taking = free ? taker : nil
        // Made before the session runs: a layer joined to a running session stalls it a moment.
        let picture = taker.preview
        // Every wait on the camera has its limit here, outside the camera's own queue: a camera that
        // blocks there can't hold this call.
        let ready = free ? await Self.within(.seconds(3), else: false) { await taker.start() } : false
        times["started"] = passed()
        var data: Data?
        var camera: [String: Any] = [:]
        var shots = 0
        // Where the lens stood for the photo handed on.
        var focus: Int?
        if ready, mine == self.turn {
            host.showStand(picture)
            // Before it settles: the photo is weighed for the light it is taken in.
            if self.wantsLight {
                _ = await Self.within(.seconds(1), else: false) {
                    // Print is lit gently: a full light close to a shiny label is mostly glare.
                    await taker.light(words ? StillTaker.gentle : 1)
                    return true
                }
            }
            await taker.settled()
            await Self.within(.seconds(2), else: ()) { await taker.focus() }
            times["settled"] = passed()
            camera = taker.said()
            let isLit = (camera["torch"] as? Int ?? 0) > 0
            let soft = camera["focusing"] as? Bool == true || (isLit && camera["lighting"] as? Bool == true)
            data = await Self.within(.seconds(4), else: nil) { await taker.take() }
            shots = 1
            focus = camera["focus"] as? Int
            times["taken"] = passed()
            // Nothing in it reads, or the camera never came to rest: most likely blurred (B-4491), or glared by our light
            // (B-5788). Once more, without that light and its focus found anew, before anyone is told; not where the
            // phone was slow already, so that the call still ends well within the page's limit.
            var read: Int?
            if words, let first = data, passed() < 4000, mine == self.turn {
                read = await Self.within(.seconds(1), else: nil) { await StillTaker.wordsIn(first) }
            }
            if read == 0 || (read != nil && soft), mine == self.turn {
                camera["firstLens"] = camera["lens"]
                camera["firstFocus"] = camera["focus"]
                camera["firstTorch"] = camera["torch"]
                camera["firstWords"] = read
                if isLit { _ = await Self.within(.seconds(1), else: false) { await taker.light(0); return true } }
                await Self.within(.seconds(2), else: ()) { await taker.focus() }
                camera.merge(taker.said()) { _, new in new }
                // A second that fails takes nothing away: the first is handed on, and so is one that reads better.
                if let second = await Self.within(.seconds(3), else: nil, { await taker.take() }) {
                    shots = 2
                    let again = await Self.within(.milliseconds(800), else: nil) { await StillTaker.wordsIn(second) }
                    camera["words"] = again
                    // One nobody could count takes the place only of one with no words: it may be a dark one.
                    if again.map({ $0 >= (read ?? 0) }) ?? (read == 0) {
                        data = second
                        focus = camera["focus"] as? Int
                        camera["kept"] = 2
                    }
                }
                times["again"] = passed()
            }
        }
        // The photo is in hand, and no other is taken: the page says so now, not once the scanner is back.
        if data != nil, mine == self.turn { notifyListeners("shot", data: [:]) }
        let near = focus.map { $0 <= StillTaker.nearest } ?? false
        if free { self.returns.giveBack { await taker.stop() } }
        let released = await self.returns.allBack(within: .seconds(2))
        if self.taking === taker { self.taking = nil }
        if data == nil, let why = free ? taker.why : "kept" { camera["why"] = why }
        times["released"] = passed()
        CameraLog.note("photo", [
            "by": "own", "times": times, "camera": camera, "before": before, "came": data != nil,
            "shots": shots, "near": near, "stopped": free, "ready": ready, "released": released,
            "itself": itself
        ])
        // The scanner again, unless the scan was stopped or left meanwhile.
        if mine == self.turn {
            self.forget(replaced: true)
            // The one before it goes first, as when a scan is closed (`runFresh`).
            host.clearScanner()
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
                self.pulse.photoTaken(data != nil, at: .now)
                self.watch(scanner)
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
        CameraLog.note("back", ["ms": passed()])
        let said: [String: Any] = ["times": times, "camera": camera, "before": before]
        guard let data, let photo = UIImage(data: data) else {
            return (nil, said.merging(["failed": ready ? "failed" : "camera"]) { _, new in new })
        }
        return (photo, said.merging(["by": "own", "near": near]) { _, new in new })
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

    /// The scan ended by itself: the app left, or the camera went away.
    @MainActor private func ended(_ why: String) {
        CameraLog.note("ended", ["why": why])
        turn += 1
        renewing = false
        lightOut()
        forget()
        notifyListeners("ended", data: ["why": why])
    }

    /// `replaced`: a fresh scanner of the same scan comes, and a wait for its light goes on with it (`lightAgain`).
    @MainActor private func forget(replaced: Bool = false) {
        gate.drop()
        if !replaced { awaitsLight = nil }
        current = []
        litWords = LitWords()
        rowsRead = [:]
    }

    /// Everything in view, at most ten times a second, the last change always sent.
    @MainActor private func changed(_ items: [RecognizedItem]) {
        current = items
        if pulse.silent, !items.isEmpty { CameraLog.note("words") }
        pulse.said(empty: items.isEmpty, at: .now)
        if !holding { gate.changed() }
    }

    @MainActor private func send() {
        guard !holding, awaitsLight == nil, let scanner = host?.scanner, let page = host?.web.webView else { return }
        var lines: [[String: Any]] = []
        var barcodes: [[String: Any]] = []
        for item in current where counts(item) {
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
                let page = try Self.read(image, way, level, asked, below: 0)
                CameraLog.read(words: !page.lines.isEmpty)
                call.resolve(page.answer)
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
    /// (indexes), a scan with a line typed over it. `drawn`: some page was. `from` and `to` (indexes, `to` left out)
    /// ask for other pages than the first: lines and `pictures` then count from `from`, `stopPdf` ends the reading
    /// after the page in hand, and a page that fails ends it there with what came before. "page" says each page's
    /// own number, from 1, as it starts.
    @objc func readPdf(_ call: CAPPluginCall) {
        let level = Self.level(of: call)
        let asked = Self.asked(by: call)
        let pictures = Set((call.getArray("pictures") ?? []).compactMap { ($0 as? NSNumber)?.intValue })
        guard let data = Data(base64Encoded: call.getString("data") ?? ""),
            let document = PDFDocument(data: data), !document.isLocked
        else { return call.resolve(["failed": "unreadable"]) }
        let from = max(call.getInt("from") ?? 0, 0)
        let to = min(document.pageCount, call.getInt("to") ?? Self.pageLimit)
        let stops = pdfStops.count
        DispatchQueue.global(qos: .userInitiated).async {
            var all = Page()
            var drawn = false
            var pagesRead = 0
            for index in from..<max(from, to) {
                if from > 0, pagesRead > 0, self.pdfStops.count != stops { break }
                self.notifyListeners("page", data: ["page": index + 1])
                do {
                    // A drawn page is tens of megabytes: each goes before the next is drawn.
                    try autoreleasepool {
                        guard let page = document.page(at: index) else { return }
                        var one = Self.ownText(of: page, below: all.bottom)
                        if one.lines.isEmpty || pictures.contains(index - from) {
                            if let image = Self.draw(page) {
                                one = try Self.read(image, .up, level, asked, below: all.bottom)
                                drawn = true
                            } else if one.lines.isEmpty {
                                return
                            }
                        }
                        // Each page leans its own way: the page turns them level one by one.
                        one.lines = one.lines.map { $0.merging(["page": index - from]) { _, new in new } }
                        all.add(one)
                    }
                } catch {
                    if from > 0, pagesRead > 0 { break }
                    return call.resolve(["failed": "unreadable"])
                }
                pagesRead += 1
            }
            var answer = all.answer
            answer["pages"] = document.pageCount
            answer["pagesRead"] = pagesRead
            answer["drawn"] = drawn
            call.resolve(answer)
        }
    }

    /// How often a reading of further pages was told to stop: each compares it with what it was as it began.
    private let pdfStops = Stops()
    private final class Stops: @unchecked Sendable {
        private let lock = NSLock()
        private var told = 0
        var count: Int { lock.withLock { told } }
        func tell() { lock.withLock { told += 1 } }
    }

    /// Ends the reading of a PDF's further pages after the page in hand, which `readPdf` then answers with.
    @objc func stopPdf(_ call: CAPPluginCall) {
        pdfStops.tell()
        call.resolve()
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
    /// Why no photo came, as a kind: the first thing that went wrong.
    private let wrong = Wrong()
    var why: String? { wrong.kind }
    private final class Wrong: @unchecked Sendable {
        private let lock = NSLock()
        private var first: String?
        var kind: String? { lock.withLock { first } }
        func say(_ kind: String) { lock.withLock { first = first ?? kind } }
    }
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
                else {
                    self.wrong.say(self.over ? "stopped" : "noCamera")
                    return said.resume(returning: false)
                }
                self.session.beginConfiguration()
                self.session.sessionPreset = .photo
                guard self.session.canAddInput(input), self.session.canAddOutput(self.output) else {
                    self.session.commitConfiguration()
                    self.wrong.say("refused")
                    return said.resume(returning: false)
                }
                self.session.addInput(input)
                self.session.addOutput(self.output)
                if let link = self.output.connection(with: .video) { Self.turn(link, to: self.angle) }
                if let link = self.preview.connection { Self.turn(link, to: self.angle) }
                self.session.commitConfiguration()
                _ = self.zoomToWide(camera)
                self.camera = camera
                guard !self.over else { return said.resume(returning: false) }
                self.session.startRunning()
                // The scanner may not have let the camera go yet: again, for as long as `photo` waits for this.
                for _ in 0..<6 where !self.runs {
                    Thread.sleep(forTimeInterval: 0.3)
                    if !self.session.isRunning { self.session.startRunning() }
                }
                // Starting may choose the camera's format anew: the zoom is said again. Without it the photo would
                // hold more than the live view showed, and the page would cut out the wrong part: no photo then.
                let framed = self.zoomToWide(camera)
                if !self.runs { self.wrong.say(self.session.isInterrupted ? "interrupted" : "notRunning") }
                if !framed { self.wrong.say("notFramed") }
                said.resume(returning: framed && self.runs)
            }
        }
    }

    /// The camera is ours: running, and not taken from us.
    private var runs: Bool { session.isRunning && !session.isInterrupted }

    /// Cameras as one start at their widest lens: the wide lens's own view, which the live view showed, is the
    /// first step up. Whether the camera shows that view: a phone's one lens does, and one whose settings can't be
    /// had just now, asked twice, doesn't.
    private func zoomToWide(_ camera: AVCaptureDevice) -> Bool {
        guard let wide = camera.virtualDeviceSwitchOverVideoZoomFactors.first else { return true }
        if (try? camera.lockForConfiguration()) == nil {
            Thread.sleep(forTimeInterval: 0.1)
            guard (try? camera.lockForConfiguration()) != nil else { return false }
        }
        camera.videoZoomFactor = CGFloat(truncating: wide)
        camera.unlockForConfiguration()
        return true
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

    /// How strong our light is for a photo of print, of 1. A guess from one phone's log, which now says it.
    static let gentle: Float = 0.3

    /// The phone's light for this photo, this strong (0: out), where the camera has one: it goes out with the session.
    func light(_ level: Float) async {
        await withCheckedContinuation { (said: CheckedContinuation<Void, Never>) in
            queue.async {
                defer { said.resume() }
                guard !self.over, let camera = self.camera, camera.hasTorch,
                    camera.isTorchModeSupported(level > 0 ? .on : .off),
                    (try? camera.lockForConfiguration()) != nil
                else { return }
                if level <= 0 {
                    camera.torchMode = .off
                } else if level >= 1 || (try? camera.setTorchModeOn(level: level)) == nil {
                    // A phone too warm for the level asked for may have some left.
                    camera.torchMode = .on
                }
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

    /// A lens whose focus stands here, in hundredths, is at its nearest: what it looks at may be closer still.
    static let nearest = 5

    /// Focuses once more on the middle, where the thing is held, and waits for it: about a third of a second, two at
    /// most. Held too close for the wide lens, it goes over to the ultra-wide here: left to itself, the phone did so
    /// only after the photo, which came out with no words (B-4491).
    func focus() async {
        guard let camera else { return }
        if isNear(camera), await goCloser() { try? await Task.sleep(for: .milliseconds(200)) }
        await withCheckedContinuation { (said: CheckedContinuation<Void, Never>) in
            queue.async {
                defer { said.resume() }
                guard !self.over, (try? camera.lockForConfiguration()) != nil else { return }
                if camera.isFocusPointOfInterestSupported { camera.focusPointOfInterest = CGPoint(x: 0.5, y: 0.5) }
                if camera.isFocusModeSupported(.autoFocus) { camera.focusMode = .autoFocus }
                camera.unlockForConfiguration()
            }
        }
        // It says that it focuses a moment after it was asked to.
        try? await Task.sleep(for: .milliseconds(150))
        for _ in 0..<10 where camera.isAdjustingFocus || camera.isAdjustingExposure {
            try? await Task.sleep(for: .milliseconds(100))
        }
    }

    private func isNear(_ camera: AVCaptureDevice) -> Bool {
        Int((camera.lensPosition * 100).rounded()) <= Self.nearest
    }

    /// The ultra-wide lens, where it can focus close up: a hair under the zoom at which the phone goes over to the wide
    /// one, so the photo holds what the live view showed. Whether it went. An ultra-wide that can't focus (older
    /// phones) sees nothing close any sharper.
    private func goCloser() async -> Bool {
        await withCheckedContinuation { said in
            queue.async {
                guard !self.over, let camera = self.camera,
                    let wide = camera.virtualDeviceSwitchOverVideoZoomFactors.first,
                    camera.activePrimaryConstituent?.deviceType == .builtInWideAngleCamera,
                    camera.constituentDevices.contains(where: {
                        $0.deviceType == .builtInUltraWideCamera && $0.isFocusModeSupported(.autoFocus)
                    }),
                    (try? camera.lockForConfiguration()) != nil
                else { return said.resume(returning: false) }
                camera.videoZoomFactor = max(CGFloat(truncating: wide) * 0.99, camera.minAvailableVideoZoomFactor)
                camera.unlockForConfiguration()
                said.resume(returning: true)
            }
        }
    }

    /// How many lines of words can be made out in a photo: a quick, rough look at a smaller copy. What they say is
    /// dropped here. Nil for one that can't be looked at.
    static func wordsIn(_ data: Data) async -> Int? {
        await Task.detached(priority: .userInitiated) {
            let small: [CFString: Any] = [
                kCGImageSourceCreateThumbnailFromImageAlways: true,
                kCGImageSourceCreateThumbnailWithTransform: true,
                kCGImageSourceThumbnailMaxPixelSize: 2000
            ]
            guard let source = CGImageSourceCreateWithData(data as CFData, nil),
                let image = CGImageSourceCreateThumbnailAtIndex(source, 0, small as CFDictionary)
            else { return nil }
            let words = VNRecognizeTextRequest()
            words.recognitionLevel = .fast
            words.usesLanguageCorrection = false
            guard (try? VNImageRequestHandler(cgImage: image).perform([words])) != nil else { return nil }
            return (words.results ?? []).filter { ($0.topCandidates(1).first?.string.count ?? 0) > 2 }.count
        }.value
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
            "lens": lens, "focusing": camera.isAdjustingFocus, "lighting": camera.isAdjustingExposure,
            "zoom": Int((camera.videoZoomFactor * 100).rounded()),
            "focus": Int((camera.lensPosition * 100).rounded()),
            "torch": Int((camera.torchLevel * 100).rounded())
        ]
    }

    /// The same of the phone's back camera while another has it (the text scanner): it tells the truth only if
    /// the scanner uses that same camera, which is not known.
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
                else {
                    self.wrong.say("lost")
                    return said.resume(returning: nil)
                }
                self.answer = { said.resume(returning: $0) }
                self.output.capturePhoto(with: AVCapturePhotoSettings(), delegate: self)
                self.queue.asyncAfter(deadline: .now() + Self.limit) { [weak self] in
                    guard let self, self.answer != nil else { return }
                    self.wrong.say("late")
                    self.end(nil)
                }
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
        if data == nil { wrong.say("error \((error as NSError?)?.code ?? 0)") }
        queue.async { self.end(data) }
    }

    /// A capture that ended in an error alone is answered at once, not at the limit.
    func photoOutput(
        _ output: AVCapturePhotoOutput, didFinishCaptureFor resolvedSettings: AVCaptureResolvedPhotoSettings,
        error: Error?
    ) {
        guard let error else { return }
        wrong.say("error \((error as NSError).code)")
        queue.async { self.end(nil) }
    }
}
