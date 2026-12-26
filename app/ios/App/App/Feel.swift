import CoreHaptics
import UIKit

/// What the hands feel. One long tremble runs all the time a race needs it, and only its strength changes. Starting a new one for every kerb stone would come too late.
final class Feel {
    private var engine: CHHapticEngine?
    private var player: CHHapticAdvancedPatternPlayer?
    private var fade: DispatchWorkItem?
    private let able = CHHapticEngine.capabilitiesForHardware().supportsHaptics

    private func start() -> CHHapticEngine? {
        guard able else { return nil }
        if let engine { return engine }
        guard let made = try? CHHapticEngine() else { return nil }
        made.playsHapticsOnly = true
        made.isAutoShutdownEnabled = true
        // A call, another app, or iOS itself may take the motor away.
        made.stoppedHandler = { [weak self] _ in DispatchQueue.main.async { self?.player = nil; self?.engine = nil } }
        made.resetHandler = { [weak self] in DispatchQueue.main.async { self?.player = nil; self?.engine = nil } }
        guard (try? made.start()) != nil else { return nil }
        engine = made
        return made
    }

    /// strong: deep, off the road. weak: fine, on kerbs and sliding tyres. Dies away unless it is said again.
    func tremble(strong: Float, weak: Float) {
        guard let engine = start() else { return }
        do {
            if player == nil {
                let event = CHHapticEvent(eventType: .hapticContinuous, parameters: [.init(parameterID: .hapticIntensity, value: 1), .init(parameterID: .hapticSharpness, value: 0.5)], relativeTime: 0, duration: 30)
                player = try engine.makeAdvancedPlayer(with: CHHapticPattern(events: [event], parameters: []))
                player?.loopEnabled = true
                try player?.start(atTime: CHHapticTimeImmediate)
            }
            let sharp = (weak - strong) / max(0.05, weak + strong) * 0.5
            try player?.sendParameters([.init(parameterID: .hapticIntensityControl, value: min(1, max(strong, weak)), relativeTime: 0), .init(parameterID: .hapticSharpnessControl, value: sharp, relativeTime: 0)], atTime: CHHapticTimeImmediate)
        } catch { player = nil; self.engine = nil }
        fade?.cancel()
        let end = DispatchWorkItem { [weak self] in try? self?.player?.stop(atTime: CHHapticTimeImmediate); self?.player = nil }
        fade = end
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.13, execute: end)
    }

    func knock(_ k: Float) {
        guard let engine = start() else { return }
        let event = CHHapticEvent(eventType: .hapticTransient, parameters: [.init(parameterID: .hapticIntensity, value: min(1, k)), .init(parameterID: .hapticSharpness, value: 0.75 - 0.5 * min(1, k))], relativeTime: 0)
        do { try engine.makePlayer(with: CHHapticPattern(events: [event], parameters: [])).start(atTime: CHHapticTimeImmediate) } catch { self.engine = nil }
    }
}
