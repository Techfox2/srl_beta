/** The little of WebHID that wheels need (TypeScript doesn't know it), and what a language for wheels has to be able to do. No browser code, so tests can hand in a pretend wheel. */
export interface HidItem {
  isAbsolute?: boolean; isArray?: boolean; isRange?: boolean; hasNull?: boolean; /** Page and usage in one number: page << 16 | usage. */ usages?: number[]; usageMinimum?: number; usageMaximum?: number;
  /** Bits of one field, and how many of them follow each other. */ reportSize?: number; reportCount?: number; unitExponent?: number; logicalMinimum?: number; logicalMaximum?: number; physicalMinimum?: number; physicalMaximum?: number; /** Padding is constant. */ isConstant?: boolean;
}
export interface HidReport { reportId?: number; items?: HidItem[] }
export interface HidCollection { usagePage?: number; usage?: number; type?: number; children?: HidCollection[]; inputReports?: HidReport[]; outputReports?: HidReport[]; featureReports?: HidReport[] }
export interface HidInput extends Event { reportId: number; data: DataView }
/** One interface of a device. A wheel often has several of them, and only one listens. */
export interface HidDevice extends EventTarget {
  readonly opened: boolean; readonly vendorId: number; readonly productId: number; readonly productName: string; readonly collections: readonly HidCollection[];
  open(): Promise<void>; close(): Promise<void>; sendReport(id: number, data: Uint8Array): Promise<void>; sendFeatureReport(id: number, data: Uint8Array): Promise<void>; receiveFeatureReport(id: number): Promise<DataView>;
}
export interface HidFilter { vendorId?: number; productId?: number; usagePage?: number; usage?: number }
export interface Hid extends EventTarget { getDevices(): Promise<HidDevice[]>; requestDevice(o: { filters: HidFilter[] }): Promise<HidDevice[]> }

/** A wheel that is open and understood. Nobody calls two of these at the same time: whoever uses it waits for the promise first. */
export interface Speaker {
  /** Once, after the device is open. Afterwards the wheel is quiet and loose, and ready for `push`. `range`: degrees from lock to lock. Throws an Error whose message a player can read. */ start(range: number): Promise<void>;
  /** The force from now on, -1 to 1 of all this wheel can do. Above 0 it turns the rim clockwise, as the driver sees it. */ push(force: number): Promise<void>;
  /** All forces off, at once. `push` works again afterwards. */ stop(): Promise<void>;
  /** The wheel itself resists being turned, 0 to 1, without the delay a force from the game has. Missing where a wheel can't. */ damp?(k: number): Promise<void>;
  /** Degrees from lock to lock. Missing where a wheel can't be told. */ range?(deg: number): Promise<void>;
  /** Milliseconds after which the wheel lets go by itself when nothing new comes, even if the page hangs. Missing where it holds the last force for ever. */ readonly fuse?: number;
}
/** One way to talk to wheels. */
export interface Language { readonly name: string; /** Does this interface understand it? Looks at numbers and reports only and sends nothing. */ fits(d: HidDevice): boolean; speak(d: HidDevice): Speaker }
