import AVFoundation
import Capacitor
import UIKit
import VisionKit

/// Holds the web view and, while scanning, Apple's camera behind it: Capacitor's controller has the web view as
/// its own root view, so nothing can be put behind it from inside.
class CaptureHostController: UIViewController {
    let web = CaretookViewController()
    private(set) var scanner: DataScannerViewController?
    /// Where the page shows the camera, in its own points.
    private var window = CGRect.zero
    private let cover = UIView()
    private var stand: UIView?
    /// The scanner's last picture, held still over every camera while they change hands (`holdFrame`).
    private var frame: UIView?

    /// Told when the app's leaving has ended a scan.
    var onLeft: (() -> Void)?

    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = .systemBackground
        addChild(web)
        view.addSubview(web.view)
        web.didMove(toParent: self)
        web.textCapture.host = self
        cover.backgroundColor = .systemBackground

        let center = NotificationCenter.default
        center.addObserver(self, selector: #selector(leaving), name: UIApplication.willResignActiveNotification, object: nil)
        center.addObserver(self, selector: #selector(left), name: UIApplication.didEnterBackgroundNotification, object: nil)
        center.addObserver(self, selector: #selector(back), name: UIApplication.didBecomeActiveNotification, object: nil)
    }

    override func viewDidLayoutSubviews() {
        super.viewDidLayoutSubviews()
        web.view.frame = view.bounds
        cover.frame = view.bounds
    }

    func place(in window: CGRect) {
        self.window = window
        guard let scanner, let page = web.webView else { return }
        scanner.view.frame = view.convert(window, from: page)
        stand?.frame = scanner.view.frame
        frame?.frame = scanner.view.frame
        stand?.layer.sublayers?.forEach { $0.frame = stand?.bounds ?? .zero }
    }

    /// Shows the camera where `place` last said.
    func show(_ scanner: DataScannerViewController) {
        removeScanner(keepingFrame: true)
        self.scanner = scanner
        addChild(scanner)
        view.insertSubview(scanner.view, belowSubview: frame ?? web.view)
        place(in: window)
        scanner.didMove(toParent: self)
        seeThrough(true)
        view.layoutIfNeeded()
        UIApplication.shared.isIdleTimerDisabled = true
    }

    /// A still's own camera shows its picture where the scanner's was, under the page, while the scanner rests.
    /// It goes with the scanner it stands over: the next scanner shown takes its place with no gap between.
    func showStand(_ picture: CALayer) {
        removeStand()
        guard let scanner else { return }
        let stand = UIView(frame: scanner.view.frame)
        stand.backgroundColor = .black
        picture.frame = stand.bounds
        stand.layer.addSublayer(picture)
        view.insertSubview(stand, aboveSubview: scanner.view)
        self.stand = stand
    }

    func removeStand() {
        stand?.removeFromSuperview()
        stand = nil
    }

    /// The picture on show stands still from here on, whatever camera runs under it: a photo by our own camera
    /// changes cameras twice, each with its own view of the thing, dark as it starts (the user, 2026-12-27: "it
    /// jumps around and is confusing"). iOS hands over the scanner's picture only as a view, which can't be looked
    /// into; where it is empty or none comes, the dark behind it covers the changes all the same. In memory only.
    /// It always goes by itself (`PictureHold`).
    func holdFrame() {
        dropFrame()
        guard let scanner else { return }
        let held = UIView(frame: scanner.view.frame)
        held.backgroundColor = .black
        held.clipsToBounds = true
        held.isUserInteractionEnabled = false
        if let picture = scanner.view.snapshotView(afterScreenUpdates: false) { held.addSubview(picture) }
        view.insertSubview(held, belowSubview: web.view)
        frame = held
        hold.begin()
    }

    /// The scanner is back: the held picture fades once a live one moves under it, and `ready` says so too.
    func letFrameGo(when ready: @escaping @MainActor () -> Bool = { true }) {
        hold.letGo(when: ready)
    }

    /// The scan is over: gone at once.
    func dropFrame() {
        hold.drop()
    }

    private lazy var hold = PictureHold(
        live: { [weak self] in (self?.scanner).map { Self.previews(in: $0.view.layer) } ?? false },
        lift: { [weak self] slowly in
            guard let held = self?.frame else { return }
            self?.frame = nil
            guard slowly else { return held.removeFromSuperview() }
            UIView.animate(withDuration: 0.2) { held.alpha = 0 } completion: { _ in held.removeFromSuperview() }
        }
    )

    /// Whether a camera's picture under this layer is moving.
    private static func previews(in layer: CALayer) -> Bool {
        if let picture = layer as? AVCaptureVideoPreviewLayer { return picture.isPreviewing }
        return (layer.sublayers ?? []).contains { previews(in: $0) }
    }

    func removeScanner(keepingFrame: Bool = false) {
        removeStand()
        if !keepingFrame { dropFrame() }
        #if DEBUG && !LABEL_CHECK
        if !keepingFrame { weighed.removeFromSuperview() }
        #endif
        guard let scanner else { return }
        self.scanner = nil
        scanner.stopScanning()
        scanner.delegate = nil
        scanner.willMove(toParent: nil)
        scanner.view.removeFromSuperview()
        scanner.removeFromParent()
        seeThrough(false)
        UIApplication.shared.isIdleTimerDisabled = false
    }

    #if DEBUG && !LABEL_CHECK
    private lazy var weighed: UILabel = {
        let line = UILabel()
        line.font = .monospacedSystemFont(ofSize: 12, weight: .regular)
        line.textColor = .white
        line.backgroundColor = .black
        line.textAlignment = .center
        line.numberOfLines = 2
        line.isUserInteractionEnabled = true
        line.addGestureRecognizer(UITapGestureRecognizer(target: self, action: #selector(forgetLight)))
        return line
    }()
    private var weighedSaid = ""
    /// Where the page keeps the person's choice (lib/scan/scanLight.ts). Read here and not asked of the page, whose
    /// code for it would be in a release too; `lightScope.test.mjs` holds the two keys the same.
    private static let lightKey = "caretook:scan-light"

    /// How bright the scan's camera found it, over the page until the scan ends: to settle `darkBelow` on a phone
    /// (B-4658), whether the light was chosen or not. In a debug build alone, never in a release; on the screen only,
    /// kept and logged nowhere. Not in the label check: its picture is the app's, and it is told the reading
    /// (`TextCapture.tellWeighed`).
    func showWeighed(_ seen: Float?, darkBelow: Float, on: Bool) {
        weighedSaid = "brightness \(seen.map { String(format: "%.1f", $0) } ?? "can't say"), dark below \(darkBelow)"
        drawWeighed("by itself: \(on ? "on" : "off")")
        weighed.frame = CGRect(x: 0, y: 0, width: min(view.bounds.width - 16, 320), height: 44)
        weighed.center = CGPoint(x: view.bounds.midX, y: view.safeAreaInsets.top + 90)
        view.addSubview(weighed)
        showLightChoice()
    }

    /// The line says the choice the page keeps, where there is one: at a scan's start, and as the light is tapped.
    func showLightChoice() {
        web.webView?.evaluateJavaScript("localStorage.getItem('\(Self.lightKey)')") { [weak self] kept, failed in
            if failed != nil { self?.drawWeighed("the kept choice couldn't be read") }
            guard let kept = kept as? String else { return }
            self?.drawWeighed("your choice: \(kept), tap to forget")
        }
    }

    private func drawWeighed(_ light: String) {
        weighed.text = "\(weighedSaid)\n\(light)"
    }

    @objc private func forgetLight() {
        web.webView?.evaluateJavaScript("localStorage.removeItem('\(Self.lightKey)')") { [weak self] _, failed in
            self?.drawWeighed(failed == nil ? "no choice kept: open the scan again" : "not forgotten")
        }
    }
    #endif

    private func seeThrough(_ on: Bool) {
        guard let page = web.webView else { return }
        let color: UIColor = on ? .clear : .systemBackground
        page.isOpaque = !on
        page.backgroundColor = color
        page.scrollView.backgroundColor = color
    }

    // iOS photographs the app for its switcher as it leaves: no label may be in it.
    @objc private func leaving() {
        guard scanner != nil else { return }
        cover.frame = view.bounds
        view.addSubview(cover)
    }

    @objc private func left() {
        guard scanner != nil else { return }
        removeScanner()
        onLeft?()
    }

    @objc private func back() {
        cover.removeFromSuperview()
    }

    override var childForStatusBarStyle: UIViewController? { web }
    override var childForStatusBarHidden: UIViewController? { web }
    override var childForHomeIndicatorAutoHidden: UIViewController? { web }
    override var supportedInterfaceOrientations: UIInterfaceOrientationMask { web.supportedInterfaceOrientations }
}
