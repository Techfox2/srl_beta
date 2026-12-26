import SwiftUI
import Capacitor

struct CapacitorView: UIViewControllerRepresentable {
    func makeUIViewController(context: Context) -> CAPBridgeViewController { GameViewController() }
    func updateUIViewController(_ controller: CAPBridgeViewController, context: Context) {}
}
