#![cfg(windows)]

use base64::{engine::general_purpose::STANDARD, Engine};
use minisign_verify::{PublicKey, Signature};
use std::fs;

#[test]
#[ignore = "requires the signed Windows release bundle"]
fn check_signed_bundle() {
    let config: serde_json::Value =
        serde_json::from_str(include_str!("../tauri.conf.json")).unwrap();
    let root = std::path::Path::new("target/release/bundle");
    let manifest: serde_json::Value =
        serde_json::from_slice(&fs::read(root.join("nsis/latest.json")).unwrap()).unwrap();
    let decode = |s: &str| String::from_utf8(STANDARD.decode(s).unwrap()).unwrap();
    let key = PublicKey::decode(&decode(
        config["plugins"]["updater"]["pubkey"].as_str().unwrap(),
    ))
    .unwrap();
    assert_eq!(manifest["version"], config["version"]);
    let version = format!("version:{}", env!("CARGO_PKG_VERSION"));
    let platforms = manifest["platforms"].as_object().unwrap();
    assert!(platforms.contains_key("windows-x86_64-nsis"));
    for (platform, artifact) in platforms {
        let sig = Signature::decode(&decode(artifact["signature"].as_str().unwrap())).unwrap();
        let name = artifact["url"]
            .as_str()
            .unwrap()
            .rsplit('/')
            .next()
            .unwrap();
        let dir = if platform.ends_with("-msi") {
            "msi"
        } else {
            "nsis"
        };
        let mut bytes = fs::read(root.join(dir).join(name)).unwrap();
        key.verify(&bytes, &sig, true).unwrap();
        assert!(sig
            .trusted_comment()
            .split('\t')
            .any(|field| field == version));
        bytes[0] ^= 1;
        assert!(key.verify(&bytes, &sig, true).is_err());
    }
}
