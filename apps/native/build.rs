fn main() {
    println!("cargo:rerun-if-changed=resources/icon.ico");
    if std::env::var("CARGO_CFG_TARGET_OS").as_deref() != Ok("windows") {
        return;
    }
    // GPUI loads icon resource 1 for its windows and the taskbar.
    winresource::WindowsResource::new()
        .set_icon("resources/icon.ico")
        .set("ProductName", "Chess Desktop")
        .set("FileDescription", "Chess Desktop")
        .set("LegalCopyright", "Copyright (c) 2026 vocal")
        .compile()
        .expect("failed to embed the Windows resources");
}
