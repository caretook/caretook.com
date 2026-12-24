import Foundation
import Speech

/// A language model built on the phone from the taught names.
enum TaughtModel {
    private static func folder(_ region: String) throws -> URL {
        let folder = URL.applicationSupportDirectory.appending(path: "taught/\(region)", directoryHint: .isDirectory)
        try FileManager.default.createDirectory(
            at: folder, withIntermediateDirectories: true,
            attributes: [.protectionKey: FileProtectionType.completeUntilFirstUserAuthentication]
        )
        return folder
    }

    /// Where the built model is, whether or not it's there yet.
    static func configuration(_ locale: Locale) throws -> SFSpeechLanguageModel.Configuration {
        let folder = try folder(locale.identifier(.bcp47))
        return SFSpeechLanguageModel.Configuration(
            languageModel: folder.appending(path: "LM"), vocabulary: folder.appending(path: "Vocab")
        )
    }

    static func isBuilt(_ locale: Locale) -> Bool {
        guard let configuration = try? configuration(locale) else { return false }
        return FileManager.default.fileExists(atPath: configuration.languageModel.path)
    }

    /// Builds the model. It can take long; it never runs on the main thread.
    static func build(_ language: Language, locale: Locale, names: [String]) async -> ModelBuild {
        let region = locale.identifier(.bcp47)
        let start = ContinuousClock.now
        do {
            try await limited(300) { @Sendable in
                let configuration = try configuration(locale)
                let data = SFCustomLanguageModelData(
                    locale: locale, identifier: "com.caretook.app.audiotrial.\(region)", version: "1"
                )
                for name in names { data.insert(phraseCount: .init(phrase: name, count: 100)) }
                let sentences = SFCustomLanguageModelData.TemplatePhraseCountGenerator()
                sentences.define(className: "name", values: names)
                for template in taughtTemplates[language] ?? [] { sentences.insert(template: template, count: 1000) }
                data.insert(phraseCountGenerator: sentences)
                let training = try folder(region).appending(path: "training.bin")
                try? FileManager.default.removeItem(at: training)
                try await data.export(to: training)
                try await SFSpeechLanguageModel.prepareCustomLanguageModel(for: training, configuration: configuration)
            }
            return ModelBuild(region: region, milliseconds: milliseconds(since: start))
        } catch {
            return ModelBuild(region: region, milliseconds: milliseconds(since: start), failure: failureKind(error))
        }
    }
}
