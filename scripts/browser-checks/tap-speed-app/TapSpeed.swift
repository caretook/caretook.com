// Real touches for the tap check of the iPhone app (../tap-speed-app.mjs): asks
// that script where to press, presses there with a short hold, and asks again,
// until it says stop. The page does the timing (../tap-probe.js): a touch from
// XCUITest is the phone's own, so the page's `:active` and keyboard act as under a finger.
import XCTest

final class TapSpeed: XCTestCase {
  private struct Step: Decodable {
    let x: Double?
    let y: Double?
    let hold: Double?
    let stop: Bool?
  }

  func testTaps() throws {
    let port = ProcessInfo.processInfo.environment["TAP_PORT"] ?? ""
    let next = try XCTUnwrap(URL(string: "http://localhost:\(port)/tap/next"))
    let app = XCUIApplication(bundleIdentifier: "com.caretook.app")
    app.launch()
    while true {
      let step = try ask(next)
      if step.stop == true { return }
      guard let x = step.x, let y = step.y else { continue }
      app.coordinate(withNormalizedOffset: .zero)
        .withOffset(CGVector(dx: x, dy: y))
        .press(forDuration: step.hold ?? 0.08)
    }
  }

  /// The script holds the answer until there is a press to make.
  private func ask(_ url: URL) throws -> Step {
    var answer: Result<Data, Error> = .failure(URLError(.timedOut))
    let asked = expectation(description: "the next press")
    var request = URLRequest(url: url)
    request.timeoutInterval = 180
    URLSession.shared.dataTask(with: request) { data, _, error in
      answer = data.map { .success($0) } ?? .failure(error ?? URLError(.unknown))
      asked.fulfill()
    }.resume()
    wait(for: [asked], timeout: 190)
    return try JSONDecoder().decode(Step.self, from: answer.get())
  }
}
