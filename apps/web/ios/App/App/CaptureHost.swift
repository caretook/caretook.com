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
        stand?.layer.sublayers?.forEach { $0.frame = stand?.bounds ?? .zero }
    }

    /// Shows the camera where `place` last said.
    func show(_ scanner: DataScannerViewController) {
        removeScanner()
        self.scanner = scanner
        addChild(scanner)
        view.insertSubview(scanner.view, belowSubview: web.view)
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

    func removeScanner() {
        removeStand()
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
