import Foundation
import FoundationModels
import Speech

/// A failure this app names itself.
struct Failure: Error {
    var kind: String
    init(_ kind: String) { self.kind = kind }
}

/// A failure's kind: a fixed word, or the error's type and code. Never its message, which could hold what was said.
func failureKind(_ error: Error) -> String {
    switch error {
    case let error as Failure:
        return error.kind
    case let error as LanguageModelSession.GenerationError:
        switch error {
        case .guardrailViolation: return "guardrail"
        case .refusal: return "refusal"
        case .exceededContextWindowSize: return "tooLong"
        case .assetsUnavailable: return "modelNotReady"
        case .rateLimited: return "rateLimited"
        case .unsupportedLanguageOrLocale: return "language"
        case .decodingFailure: return "decoding"
        case .concurrentRequests: return "concurrentRequests"
        case .unsupportedGuide: return "unsupportedGuide"
        @unknown default: return "generation \((error as NSError).code)"
        }
    case is CancellationError:
        return "cancelled"
    default:
        let known = error as NSError
        return "\(String(describing: type(of: error))) \(known.domain) \(known.code)"
    }
}

/// Runs work with a limit in seconds; past it, `timedOut` is thrown at once and the work is told to stop.
func limited<T: Sendable>(_ seconds: Double, _ work: @escaping @Sendable () async throws -> T) async throws -> T {
    let answer = FirstAnswer<T>()
    return try await withCheckedThrowingContinuation { continuation in
        answer.wait(continuation)
        let task = Task {
            do { answer.give(.success(try await work())) } catch { answer.give(.failure(error)) }
        }
        Task {
            try? await Task.sleep(for: .seconds(seconds))
            answer.give(.failure(Failure("timedOut")))
            task.cancel()
        }
    }
}

/// Hands on the first answer and drops the rest.
private final class FirstAnswer<T: Sendable>: @unchecked Sendable {
    private let lock = NSLock()
    private var continuation: CheckedContinuation<T, Error>?

    func wait(_ continuation: CheckedContinuation<T, Error>) { lock.withLock { self.continuation = continuation } }

    func give(_ answer: Result<T, Error>) {
        let waiting = lock.withLock {
            defer { continuation = nil }
            return continuation
        }
        waiting?.resume(with: answer)
    }
}

func milliseconds(since start: ContinuousClock.Instant) -> Int { Int((ContinuousClock.now - start) / .milliseconds(1)) }
