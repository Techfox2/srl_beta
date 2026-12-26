import UIKit
import Capacitor

/// What the game may ask the phone for. The other end is src/client/shell.ts.
@objc(Shell)
class Shell: CAPPlugin, CAPBridgedPlugin {
    let identifier = "Shell"
    let jsName = "Shell"
    let pluginMethods: [CAPPluginMethod] = ["feel", "knock", "wide", "awake", "keep"].map { CAPPluginMethod(name: $0, returnType: CAPPluginReturnPromise) }

    static let any: UIInterfaceOrientationMask = UIDevice.current.userInterfaceIdiom == .pad ? .all : .allButUpsideDown
    /// Which ways round the picture may stand. AppDelegate passes it on.
    static var allowed = any
    private let touch = Feel()

    @objc func feel(_ call: CAPPluginCall) {
        let strong = call.getFloat("strong") ?? 0, weak = call.getFloat("weak") ?? 0
        DispatchQueue.main.async { self.touch.tremble(strong: strong, weak: weak) }
        call.resolve()
    }

    @objc func knock(_ call: CAPPluginCall) {
        let k = call.getFloat("k") ?? 0
        DispatchQueue.main.async { self.touch.knock(k) }
        call.resolve()
    }

    @objc func awake(_ call: CAPPluginCall) {
        let on = call.getBool("on") ?? false
        DispatchQueue.main.async { UIApplication.shared.isIdleTimerDisabled = on }
        call.resolve()
    }

    @objc func keep(_ call: CAPPluginCall) {
        Keeper.shared.write(call.getString("save") ?? "")
        call.resolve()
    }

    @objc func wide(_ call: CAPPluginCall) {
        let on = call.getBool("on") ?? false
        DispatchQueue.main.async {
            guard let controller = self.bridge?.viewController, let scene = controller.view.window?.windowScene else { call.resolve(); return }
            // Whoever already holds the phone sideways keeps that side. Nothing turns over at the start of a race.
            let now = scene.interfaceOrientation
            Shell.allowed = !on ? Shell.any : now == .landscapeLeft ? .landscapeLeft : .landscapeRight
            controller.setNeedsUpdateOfSupportedInterfaceOrientations()
            scene.windows.first?.rootViewController?.setNeedsUpdateOfSupportedInterfaceOrientations()
            if on { scene.requestGeometryUpdate(.iOS(interfaceOrientations: Shell.allowed)) { CAPLog.print("turning:", $0.localizedDescription) } }
            call.resolve()
        }
    }
}
