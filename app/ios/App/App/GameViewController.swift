import UIKit
import WebKit
import Capacitor

/// The web view with the game in it. All files lie in the app (folder public), nothing is loaded from anywhere.
class GameViewController: CAPBridgeViewController {
    /// Called when the web view stands and before it loads anything.
    override func capacitorDidLoad() {
        bridge?.registerPluginInstance(Shell())
        // Before the first line of the game runs: if the web view has lost its copy of the save, it gets the one from the file.
        if let save = Keeper.shared.read(), let text = Self.quoted(save) {
            // Once for each start of the app: whoever erases everything loads the page anew, and wants it to stay erased.
            add("try { if (!sessionStorage.getItem('srl.back')) { sessionStorage.setItem('srl.back', '1'); if (localStorage.getItem('srl.save') === null) localStorage.setItem('srl.save', \(text)); } } catch (e) {}", .atDocumentStart)
        }
        #if DEBUG
        // For the test build: what to put behind the address, and a script that plays. See .github/workflows/ios.yml.
        let environment = ProcessInfo.processInfo.environment
        if let query = environment["SRL_QUERY"], let text = Self.quoted(query) { add("history.replaceState(null, '', \(text));", .atDocumentStart) }
        if let play = environment["SRL_PLAY"], let script = try? String(contentsOfFile: play, encoding: .utf8) { add(script, .atDocumentEnd) }
        #endif
    }

    private func add(_ script: String, _ when: WKUserScriptInjectionTime) {
        webView?.configuration.userContentController.addUserScript(WKUserScript(source: script, injectionTime: when, forMainFrameOnly: true))
    }

    /// A text as JavaScript writes it.
    private static func quoted(_ text: String) -> String? {
        guard let data = try? JSONSerialization.data(withJSONObject: [text]), let list = String(data: data, encoding: .utf8) else { return nil }
        return String(list.dropFirst().dropLast())
    }
}

/// When memory runs short, iOS may end the process that draws the page. Without this, a black screen would stay. The save is in its place, so the game simply starts again.
extension WebViewDelegationHandler {
    @objc func webViewWebContentProcessDidTerminate(_ webView: WKWebView) { webView.reload() }
}
