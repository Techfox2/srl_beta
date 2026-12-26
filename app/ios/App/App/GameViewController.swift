import UIKit
import WebKit
import Capacitor

/// The web view with the game in it. All files lie in the app (folder public), nothing is loaded from anywhere.
class GameViewController: CAPBridgeViewController {
    override func webViewConfiguration(for instance: InstanceConfiguration) -> WKWebViewConfiguration {
        let configuration = super.webViewConfiguration(for: instance)
        // Before the first line of the game runs: if the web view has lost its copy of the save, it gets the one from the file.
        if let save = Keeper.shared.read(), let text = Self.quoted(save) {
            add("try { if (localStorage.getItem('srl.save') === null) localStorage.setItem('srl.save', \(text)); } catch (e) {}", to: configuration)
        }
        #if DEBUG
        // For the test build: what to put behind the address, and a script that plays. See .github/workflows/ios.yml.
        let environment = ProcessInfo.processInfo.environment
        if let query = environment["SRL_QUERY"], let text = Self.quoted(query) { add("history.replaceState(null, '', \(text));", to: configuration) }
        if let play = environment["SRL_PLAY"], let script = try? String(contentsOfFile: play, encoding: .utf8) {
            configuration.userContentController.addUserScript(WKUserScript(source: script, injectionTime: .atDocumentEnd, forMainFrameOnly: true))
        }
        #endif
        return configuration
    }

    override func capacitorDidLoad() {
        bridge?.registerPluginInstance(Shell())
        webView?.isOpaque = false
        webView?.scrollView.bounces = false
        webView?.scrollView.contentInsetAdjustmentBehavior = .never
    }

    private func add(_ script: String, to configuration: WKWebViewConfiguration) {
        configuration.userContentController.addUserScript(WKUserScript(source: script, injectionTime: .atDocumentStart, forMainFrameOnly: true))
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
