// Main app only. Never use the AutoFill extension's shared access group here.
import Foundation
import LocalAuthentication
import Security
import UIKit

private enum UnlockStore {
    static let service = "com.willg.vault.app-unlock.v1"

    static func query(_ id: String) -> [String: Any] {
        [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: service,
            kSecAttrAccount as String: id,
            kSecAttrSynchronizable as String: false
        ]
    }

    static func remove(_ id: String) -> Bool {
        let status = SecItemDelete(query(id) as CFDictionary)
        guard status == errSecSuccess || status == errSecItemNotFound else { return false }
        UserDefaults.standard.removeObject(forKey: service + "." + id)
        return true
    }

    // Called from a Rust worker, never block UIKit's main thread.
    static func foreground() -> Bool {
        guard !Thread.isMainThread else { return false }
        return DispatchQueue.main.sync { UIApplication.shared.applicationState != .background }
    }
}

@_cdecl("vault_bio_kind")
public func vaultBioKind() -> Int32 {
    let context = LAContext()
    guard context.canEvaluatePolicy(.deviceOwnerAuthenticationWithBiometrics, error: nil) else { return 0 }
    switch context.biometryType {
    case .faceID: return 1
    case .touchID: return 2
    default: return 0
    }
}

// Non-secret hint for displaying the prompt. Rust checks the protected expiry too.
@_cdecl("vault_bio_expiry")
public func vaultBioExpiry(_ account: UnsafePointer<CChar>) -> Int64 {
    let id = String(cString: account)
    return Int64(UserDefaults.standard.integer(forKey: UnlockStore.service + "." + id))
}

@_cdecl("vault_bio_remove")
public func vaultBioRemove(_ account: UnsafePointer<CChar>) -> Bool {
    UnlockStore.remove(String(cString: account))
}

@_cdecl("vault_bio_save")
public func vaultBioSave(_ account: UnsafePointer<CChar>, _ bytes: UnsafePointer<UInt8>,
                         _ length: Int, _ expiry: Int64) -> Int32 {
    guard UnlockStore.foreground(), length > 0 else { return 1 }
    let id = String(cString: account)
    let context = LAContext()
    context.localizedFallbackTitle = ""
    guard context.canEvaluatePolicy(.deviceOwnerAuthenticationWithBiometrics, error: nil) else { return 2 }
    let done = DispatchSemaphore(value: 0)
    var approved = false
    context.evaluatePolicy(.deviceOwnerAuthenticationWithBiometrics,
                           localizedReason: "Enable biometric unlock for this vault") { success, _ in
        approved = success
        done.signal()
    }
    done.wait()
    guard approved, UnlockStore.foreground() else { return 1 }
    guard let access = SecAccessControlCreateWithFlags(nil,
        kSecAttrAccessibleWhenPasscodeSetThisDeviceOnly, .biometryCurrentSet, nil),
        UnlockStore.remove(id) else { return 2 }
    var item = UnlockStore.query(id)
    item[kSecAttrAccessControl as String] = access
    item[kSecValueData as String] = Data(bytes: bytes, count: length)
    guard SecItemAdd(item as CFDictionary, nil) == errSecSuccess else { return 2 }
    UserDefaults.standard.set(Int(expiry), forKey: UnlockStore.service + "." + id)
    return 0
}

@_cdecl("vault_bio_read")
public func vaultBioRead(_ account: UnsafePointer<CChar>, _ bytes: UnsafeMutablePointer<UInt8>,
                         _ length: Int) -> Int32 {
    guard UnlockStore.foreground() else { return 1 }
    let id = String(cString: account)
    let context = LAContext()
    context.localizedReason = "Unlock your vault"
    context.localizedFallbackTitle = ""
    var query = UnlockStore.query(id)
    query[kSecReturnData as String] = true
    query[kSecMatchLimit as String] = kSecMatchLimitOne
    query[kSecUseAuthenticationContext as String] = context
    var result: CFTypeRef?
    let status = SecItemCopyMatching(query as CFDictionary, &result)
    if status == errSecUserCanceled || status == errSecInteractionNotAllowed { return 1 }
    if status == errSecItemNotFound { _ = UnlockStore.remove(id) }
    guard status == errSecSuccess, let data = result as? Data, data.count == length else { return 2 }
    guard UnlockStore.foreground() else { return 1 }
    data.copyBytes(to: bytes, count: length)
    return 0
}
