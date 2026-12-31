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
            let sheets = PageSheets()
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
    override var printableRect: CGRect { paperRect.insetBy(dx: 36, dy: 36) }
}
