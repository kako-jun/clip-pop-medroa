//! Locale file tests for Issue #8 (settings tabs).
//! The shipped ja.yaml / en.yaml must both parse and expose the same key set,
//! and the two label values shortened in #8 must keep their new wording.

use std::collections::BTreeMap;
use std::path::PathBuf;

fn load_locale(name: &str) -> BTreeMap<String, String> {
    let path = PathBuf::from(env!("CARGO_MANIFEST_DIR"))
        .join("resources")
        .join("locales")
        .join(name);
    let text = std::fs::read_to_string(&path)
        .unwrap_or_else(|e| panic!("locale file {} should be readable: {e}", path.display()));
    serde_yml::from_str(&text).unwrap_or_else(|e| {
        panic!(
            "locale file {} should parse as a flat map: {e}",
            path.display()
        )
    })
}

#[test]
fn ja_and_en_locales_parse_with_identical_key_sets() {
    let ja = load_locale("ja.yaml");
    let en = load_locale("en.yaml");
    assert!(!ja.is_empty(), "ja.yaml should not be empty");
    let ja_keys: Vec<&String> = ja.keys().collect();
    let en_keys: Vec<&String> = en.keys().collect();
    assert_eq!(ja_keys, en_keys, "ja.yaml and en.yaml key sets must match");
    for (key, value) in ja.iter().chain(en.iter()) {
        assert!(
            !value.trim().is_empty(),
            "locale value for {key} must not be empty"
        );
    }
}

#[test]
fn shortened_label_values_match_issue_8_wording() {
    let ja = load_locale("ja.yaml");
    let en = load_locale("en.yaml");
    assert_eq!(
        ja.get("previewCharsLabel").map(String::as_str),
        Some("表示文字数")
    );
    assert_eq!(
        ja.get("screenOpacityLabel").map(String::as_str),
        Some("画面の濃さ")
    );
    assert_eq!(
        en.get("previewCharsLabel").map(String::as_str),
        Some("Preview length (chars)")
    );
    assert_eq!(
        en.get("screenOpacityLabel").map(String::as_str),
        Some("Screen opacity")
    );
}
