import SwiftUI
import Capacitor

@main
struct SRLApp: App {
    @UIApplicationDelegateAdaptor(AppDelegate.self) var appDelegate

    var body: some Scene {
        WindowGroup {
            CapacitorView()
                .ignoresSafeArea()
                .background(Color(red: 0.043, green: 0.047, blue: 0.071))
                .statusBarHidden(true)
                // Thumbs drive at the edges of the screen. The first swipe there belongs to the game, only the second one to the phone.
                .persistentSystemOverlays(.hidden)
                .defersSystemGestures(on: .all)
                .onOpenURL { SceneDelegateProxy.shared.handle(openURL: $0) }
        }
    }
}
