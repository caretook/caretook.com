import Capacitor
import UIKit

/// Prints the page shown (app/lib/native/print.ts) with the phone's own print dialog, since a web view's
/// `window.print` does nothing in an app. The dialog also saves or sends the pages as a PDF.
@objc(PagePrinter)
class PagePrinter: CAPPlugin, CAPBridgedPlugin, UIPrintInteractionControllerDelegate {
    let identifier = "PagePrinter"
    let jsName = "PagePrinter"
    let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "print", returnType: CAPPluginReturnPromise)
    ]

    /// The page's call, until the dialog is up.
    private var opening: CAPPluginCall?

    /// Answers once the dialog is up; rejects when it can't open.
    @objc func print(_ call: CAPPluginCall) {
        let title = call.getString("title") ?? ""
        DispatchQueue.main.async { [self] in
            guard UIPrintInteractionController.isPrintingAvailable, let page = webView, opening == nil else {
                return call.reject("The print dialog can't open")
            }
            let info = UIPrintInfo(dictionary: nil)
            info.jobName = title
            info.outputType = .general
            // The web view ignores a page's own size (`@page weekly`), so the job turns the paper.
            if call.getBool("landscape") ?? false { info.orientation = .landscape }
            let sheets = PageSheets()
            let foot = call.getObject("foot")
            sheets.foot = (start: foot?["start"] as? String ?? "", end: foot?["end"] as? String ?? "")
            sheets.addPrintFormatter(page.viewPrintFormatter(), startingAtPageAt: 0)
            let dialog = UIPrintInteractionController.shared
            dialog.printInfo = info
            dialog.printPageRenderer = sheets
            dialog.delegate = self
            opening = call
            let shown = dialog.present(animated: true) { [weak self] _, _, error in
                // Mostly answered by now, and the dialog has said any failure itself. Closed before it was
                // all the way up, the page still gets its answer, or no later print could start. Never another's.
                guard let self, self.opening === call else { return }
                if error == nil { self.answer() } else { self.refuse() }
            }
            if !shown { refuse() }
        }
    }

    func printInteractionControllerDidPresentPrinterOptions(_ controller: UIPrintInteractionController) {
        answer()
    }

    private func answer() {
        opening?.resolve()
        opening = nil
    }

    private func refuse() {
        opening?.reject("The print dialog didn't open")
        opening = nil
    }
}

/// The page's sheets, with half an inch around each: what a home printer can hold. The page's own print margins
/// are off in the app (print.ts): counted beside these, the last sheets are lost.
private class PageSheets: UIPrintPageRenderer {
    /// The line at every sheet's foot: `start` on the left, cut to fit, `end` and the sheet's number on the right.
    /// Drawn in the margin, so the page's own text stays where it was. Empty for a page with none.
    var foot = (start: "", end: "")

    /// How much larger than it prints a turned page is laid out. The web view lays one out at 1.25 CSS pixels a point
    /// and, when the page is wider, again smaller, with gaps and blank sheets left from the first. A turned page is 10
    /// inches, 960 pixels (`print:min-w-[254mm]`): laid out on 768 points it fits the first time, then is drawn on 720.
    private static let layout: CGFloat = 768.0 / 720.0

    /// The sheets' own typeface, read from the page's web font in the app; the phone's if it can't be.
    private static let footFont: UIFont = {
        let size: CGFloat = 10
        let fonts = Bundle.main.urls(forResourcesWithExtension: "woff2", subdirectory: "public/assets") ?? []
        guard let file = fonts.first(where: { $0.lastPathComponent.hasPrefix("AtkinsonHyperlegibleNext-Variable") }),
              let data = try? Data(contentsOf: file),
              let font = CTFontManagerCreateFontDescriptorFromData(data as CFData)
        else {
            NSLog("PagePrinter: the app's font is %@, so the foot is in the phone's", fonts.isEmpty ? "missing" : "unreadable")
            return .systemFont(ofSize: size)
        }
        return CTFontCreateWithFontDescriptor(font, size, nil) as UIFont
    }()

    private var turned: Bool { paperRect.width > paperRect.height }

    /// The paper inside its margins: a turned page is as wide as Letter's on any paper, A4's extra at the sides.
    private var room: CGRect {
        let room = paperRect.insetBy(dx: 36, dy: 36)
        return turned ? room.insetBy(dx: max(0, (room.width - 720) / 2), dy: 0) : room
    }

    override var printableRect: CGRect {
        guard turned else { return room }
        let wider = (Self.layout - 1) / 2
        return room.insetBy(dx: -room.width * wider, dy: -room.height * wider)
    }

    override func drawPrintFormatter(_ printFormatter: UIPrintFormatter, forPageAt pageIndex: Int) {
        guard turned, let context = UIGraphicsGetCurrentContext() else {
            return super.drawPrintFormatter(printFormatter, forPageAt: pageIndex)
        }
        context.saveGState()
        context.translateBy(x: room.midX, y: room.midY)
        context.scaleBy(x: 1 / Self.layout, y: 1 / Self.layout)
        context.translateBy(x: -room.midX, y: -room.midY)
        super.drawPrintFormatter(printFormatter, forPageAt: pageIndex)
        context.restoreGState()
    }

    override func drawPage(at pageIndex: Int, in printableRect: CGRect) {
        super.drawPage(at: pageIndex, in: printableRect)
        guard !foot.end.isEmpty else { return }
        let cut = NSMutableParagraphStyle()
        cut.lineBreakMode = .byTruncatingTail
        let look: [NSAttributedString.Key: Any] = [
            .font: Self.footFont, .foregroundColor: UIColor(white: 0.35, alpha: 1),
            .paragraphStyle: cut,
        ]
        let end = "\(foot.end) · \(pageIndex + 1) / \(numberOfPages)" as NSString
        let size = end.size(withAttributes: look)
        // Clear of a sheet filled to its last line, and where Chrome prints it.
        let top = room.maxY + 11
        let endLeft = room.maxX - ceil(size.width)
        end.draw(at: CGPoint(x: endLeft, y: top), withAttributes: look)
        let start = CGRect(x: room.minX, y: top, width: max(0, endLeft - 12 - room.minX), height: ceil(size.height))
        (foot.start as NSString).draw(in: start, withAttributes: look)
    }
}
