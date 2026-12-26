import Foundation

/// The save in a file of its own. iOS may clear what a web view has stored when the phone runs out of room, but not this. It is also part of the phone's backup.
final class Keeper {
    static let shared = Keeper()
    private let queue = DispatchQueue(label: "app.srl.keeper")
    private let file: URL

    private init() {
        let folder = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0]
        try? FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
        file = folder.appendingPathComponent("save.json")
    }

    func read() -> String? { queue.sync { try? String(contentsOf: file, encoding: .utf8) } }

    /// An empty text means that the player has erased everything.
    func write(_ text: String) {
        queue.async { [file] in
            if text.isEmpty { try? FileManager.default.removeItem(at: file); return }
            do { try Data(text.utf8).write(to: file, options: [.atomic, .completeFileProtectionUntilFirstUserAuthentication]) } catch { NSLog("SRL save: %@", error.localizedDescription) }
        }
    }
}
