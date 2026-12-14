use std::cell::RefCell;
use std::collections::HashMap;
use std::ffi::{CStr, CString, c_char, c_double, c_int, c_uint, c_ulong, c_void};
use std::path::{Path, PathBuf};
use std::ptr;
use std::rc::{Rc, Weak};
use std::sync::mpsc::Receiver;

use libloading::Library;
use vv_core::{DisplayMonitorInfo, NativeWindowKind, WindowManagerCommand};

#[repr(C)]
#[derive(Default, Clone, Copy)]
struct GdkRectangle {
    x: c_int,
    y: c_int,
    width: c_int,
    height: c_int,
}

#[repr(C)]
#[derive(Clone, Copy)]
struct GdkRgba {
    red: c_double,
    green: c_double,
    blue: c_double,
    alpha: c_double,
}

type GBoolean = c_int;
type GSourceFunc = unsafe extern "C" fn(*mut c_void) -> GBoolean;
type GClosureNotify = unsafe extern "C" fn(*mut c_void, *mut c_void);

#[derive(Clone, Copy)]
struct GtkFns {
    gtk_init_check: unsafe extern "C" fn(*mut c_int, *mut *mut *mut c_char) -> GBoolean,
    gtk_main: unsafe extern "C" fn(),
    gtk_main_quit: unsafe extern "C" fn(),
    gtk_window_new: unsafe extern "C" fn(c_int) -> *mut c_void,
    gtk_window_set_title: unsafe extern "C" fn(*mut c_void, *const c_char),
    gtk_window_set_icon_from_file:
        Option<unsafe extern "C" fn(*mut c_void, *const c_char, *mut *mut c_void) -> GBoolean>,
    gtk_window_set_default_size: unsafe extern "C" fn(*mut c_void, c_int, c_int),
    gtk_window_move: unsafe extern "C" fn(*mut c_void, c_int, c_int),
    gtk_window_fullscreen_on_monitor: unsafe extern "C" fn(*mut c_void, *mut c_void, c_int),
    gtk_window_fullscreen: unsafe extern "C" fn(*mut c_void),
    gtk_window_unfullscreen: unsafe extern "C" fn(*mut c_void),
    gtk_window_set_decorated: unsafe extern "C" fn(*mut c_void, GBoolean),
    gtk_window_present: unsafe extern "C" fn(*mut c_void),
    gtk_window_close: unsafe extern "C" fn(*mut c_void),
    gtk_widget_destroy: unsafe extern "C" fn(*mut c_void),
    gtk_widget_show_all: unsafe extern "C" fn(*mut c_void),
    gtk_container_add: unsafe extern "C" fn(*mut c_void, *mut c_void),

    gdk_display_get_default: unsafe extern "C" fn() -> *mut c_void,
    gdk_display_get_default_screen: unsafe extern "C" fn(*mut c_void) -> *mut c_void,
    gdk_display_get_n_monitors: unsafe extern "C" fn(*mut c_void) -> c_int,
    gdk_display_get_monitor: unsafe extern "C" fn(*mut c_void, c_int) -> *mut c_void,
    gdk_monitor_get_geometry: unsafe extern "C" fn(*mut c_void, *mut GdkRectangle),
    gdk_monitor_get_model: unsafe extern "C" fn(*mut c_void) -> *const c_char,
    gdk_monitor_is_primary: unsafe extern "C" fn(*mut c_void) -> GBoolean,

    g_timeout_add: unsafe extern "C" fn(c_uint, GSourceFunc, *mut c_void) -> c_uint,
    g_signal_connect_data: unsafe extern "C" fn(
        *mut c_void,
        *const c_char,
        *const c_void,
        *mut c_void,
        Option<GClosureNotify>,
        c_int,
    ) -> c_ulong,

    webkit_web_view_new: unsafe extern "C" fn() -> *mut c_void,
    webkit_web_view_load_uri: unsafe extern "C" fn(*mut c_void, *const c_char),
    webkit_web_view_get_settings: unsafe extern "C" fn(*mut c_void) -> *mut c_void,
    webkit_web_view_set_background_color: unsafe extern "C" fn(*mut c_void, *const GdkRgba),
    webkit_settings_set_enable_javascript: unsafe extern "C" fn(*mut c_void, GBoolean),
    webkit_settings_set_media_playback_requires_user_gesture: unsafe extern "C" fn(*mut c_void, GBoolean),
    webkit_settings_set_media_playback_allows_inline: unsafe extern "C" fn(*mut c_void, GBoolean),
    webkit_settings_set_enable_fullscreen: unsafe extern "C" fn(*mut c_void, GBoolean),
    webkit_settings_set_javascript_can_open_windows_automatically:
        unsafe extern "C" fn(*mut c_void, GBoolean),
}

unsafe fn load_sym<T: Copy>(lib: &Library, name: &[u8]) -> Result<T, libloading::Error> {
    let sym: libloading::Symbol<'_, T> = unsafe { lib.get(name)? };
    Ok(*sym)
}

pub struct NativeWindowHost {
    _libs: Vec<Library>,
    fns: GtkFns,
    monitors: Vec<DisplayMonitorInfo>,
    icon_path: Option<PathBuf>,
}

impl NativeWindowHost {
    pub fn try_init() -> Option<Self> {
        if std::env::var_os("DISPLAY").is_none() && std::env::var_os("WAYLAND_DISPLAY").is_none() {
            return None;
        }
        unsafe {
            let glib = Library::new("libglib-2.0.so.0").ok()?;
            let gobject = Library::new("libgobject-2.0.so.0").ok()?;
            let gdk = Library::new("libgdk-3.so.0").ok()?;
            let gtk = Library::new("libgtk-3.so.0").ok()?;
            let wk = Library::new("libwebkit2gtk-4.1.so.0")
                .or_else(|_| Library::new("libwebkit2gtk-4.0.so.37"))
                .ok()?;

            let fns = GtkFns {
                gtk_init_check: load_sym(&gtk, b"gtk_init_check\0").ok()?,
                gtk_main: load_sym(&gtk, b"gtk_main\0").ok()?,
                gtk_main_quit: load_sym(&gtk, b"gtk_main_quit\0").ok()?,
                gtk_window_new: load_sym(&gtk, b"gtk_window_new\0").ok()?,
                gtk_window_set_title: load_sym(&gtk, b"gtk_window_set_title\0").ok()?,
                gtk_window_set_icon_from_file: load_sym(&gtk, b"gtk_window_set_icon_from_file\0")
                    .ok(),
                gtk_window_set_default_size: load_sym(&gtk, b"gtk_window_set_default_size\0").ok()?,
                gtk_window_move: load_sym(&gtk, b"gtk_window_move\0").ok()?,
                gtk_window_fullscreen_on_monitor: load_sym(&gtk, b"gtk_window_fullscreen_on_monitor\0")
                    .ok()?,
                gtk_window_fullscreen: load_sym(&gtk, b"gtk_window_fullscreen\0").ok()?,
                gtk_window_unfullscreen: load_sym(&gtk, b"gtk_window_unfullscreen\0").ok()?,
                gtk_window_set_decorated: load_sym(&gtk, b"gtk_window_set_decorated\0").ok()?,
                gtk_window_present: load_sym(&gtk, b"gtk_window_present\0").ok()?,
                gtk_window_close: load_sym(&gtk, b"gtk_window_close\0").ok()?,
                gtk_widget_destroy: load_sym(&gtk, b"gtk_widget_destroy\0").ok()?,
                gtk_widget_show_all: load_sym(&gtk, b"gtk_widget_show_all\0").ok()?,
                gtk_container_add: load_sym(&gtk, b"gtk_container_add\0").ok()?,

                gdk_display_get_default: load_sym(&gdk, b"gdk_display_get_default\0").ok()?,
                gdk_display_get_default_screen: load_sym(&gdk, b"gdk_display_get_default_screen\0")
                    .ok()?,
                gdk_display_get_n_monitors: load_sym(&gdk, b"gdk_display_get_n_monitors\0").ok()?,
                gdk_display_get_monitor: load_sym(&gdk, b"gdk_display_get_monitor\0").ok()?,
                gdk_monitor_get_geometry: load_sym(&gdk, b"gdk_monitor_get_geometry\0").ok()?,
                gdk_monitor_get_model: load_sym(&gdk, b"gdk_monitor_get_model\0").ok()?,
                gdk_monitor_is_primary: load_sym(&gdk, b"gdk_monitor_is_primary\0").ok()?,

                g_timeout_add: load_sym(&glib, b"g_timeout_add\0").ok()?,
                g_signal_connect_data: load_sym(&gobject, b"g_signal_connect_data\0").ok()?,

                webkit_web_view_new: load_sym(&wk, b"webkit_web_view_new\0").ok()?,
                webkit_web_view_load_uri: load_sym(&wk, b"webkit_web_view_load_uri\0").ok()?,
                webkit_web_view_get_settings: load_sym(&wk, b"webkit_web_view_get_settings\0").ok()?,
                webkit_web_view_set_background_color: load_sym(
                    &wk,
                    b"webkit_web_view_set_background_color\0",
                )
                .ok()?,
                webkit_settings_set_enable_javascript: load_sym(
                    &wk,
                    b"webkit_settings_set_enable_javascript\0",
                )
                .ok()?,
                webkit_settings_set_media_playback_requires_user_gesture: load_sym(
                    &wk,
                    b"webkit_settings_set_media_playback_requires_user_gesture\0",
                )
                .ok()?,
                webkit_settings_set_media_playback_allows_inline: load_sym(
                    &wk,
                    b"webkit_settings_set_media_playback_allows_inline\0",
                )
                .ok()?,
                webkit_settings_set_enable_fullscreen: load_sym(
                    &wk,
                    b"webkit_settings_set_enable_fullscreen\0",
                )
                .ok()?,
                webkit_settings_set_javascript_can_open_windows_automatically: load_sym(
                    &wk,
                    b"webkit_settings_set_javascript_can_open_windows_automatically\0",
                )
                .ok()?,
            };

            let mut argc = 0;
            let mut argv: *mut *mut c_char = ptr::null_mut();
            if (fns.gtk_init_check)(&mut argc, &mut argv) == 0 {
                return None;
            }

            let monitors = query_monitors(&fns);
            let icon_path = find_icon_path();
            Some(Self {
                _libs: vec![glib, gobject, gdk, gtk, wk],
                fns,
                monitors,
                icon_path,
            })
        }
    }

    pub fn monitors(&self) -> Vec<DisplayMonitorInfo> {
        self.monitors.clone()
    }

    pub fn run(
        self,
        operator_url: String,
        initial_projector: Option<(Option<usize>, bool, String)>,
        cmd_rx: Receiver<WindowManagerCommand>,
    ) {
        let runtime = Rc::new(RefCell::new(HostRuntime {
            fns: self.fns,
            operator_win: ptr::null_mut(),
            icon_path: self.icon_path.clone(),
            children: HashMap::new(),
            cmd_rx,
        }));

        unsafe {
            let (op_win, _) = create_webview_window(
                &self.fns,
                "GloryCast",
                &operator_url,
                1440,
                900,
                GdkRgba {
                    red: 0.0,
                    green: 0.0,
                    blue: 0.0,
                    alpha: 1.0,
                },
                self.icon_path.as_deref(),
            );
            runtime.borrow_mut().operator_win = op_win;

            let destroy_sig = c"destroy";
            let quit_ctx = Box::into_raw(Box::new(Rc::downgrade(&runtime)));
            (self.fns.g_signal_connect_data)(
                op_win,
                destroy_sig.as_ptr(),
                on_operator_destroy as *const c_void,
                quit_ctx as *mut c_void,
                Some(drop_weak_runtime),
                0,
            );
            (self.fns.gtk_widget_show_all)(op_win);
            (self.fns.gtk_window_present)(op_win);

            if let Some((mon_idx, full, url)) = initial_projector {
                open_or_update_child(
                    &runtime,
                    NativeWindowKind::Projector,
                    mon_idx,
                    full,
                    &url,
                );
            }

            let poll_ctx = Box::into_raw(Box::new(Rc::downgrade(&runtime)));
            (self.fns.g_timeout_add)(35, poll_commands_cb, poll_ctx as *mut c_void);

            (self.fns.gtk_main)();

            // Cleanup any leftover Weak box pointer? GLib stops calling timeouts on quit; close any remaining children safely.
            let remaining: Vec<*mut c_void> = runtime
                .borrow_mut()
                .children
                .drain()
                .map(|(_, c)| c.win)
                .collect();
            for win in remaining {
                (self.fns.gtk_widget_destroy)(win);
            }
            let _ = Box::from_raw(poll_ctx);
        }
    }
}

unsafe fn query_monitors(fns: &GtkFns) -> Vec<DisplayMonitorInfo> {
    let mut out = Vec::new();
    let display = unsafe { (fns.gdk_display_get_default)() };
    if display.is_null() {
        return out;
    }
    let count = unsafe { (fns.gdk_display_get_n_monitors)(display) };
    for idx in 0..count {
        let mon = unsafe { (fns.gdk_display_get_monitor)(display, idx) };
        if mon.is_null() {
            continue;
        }
        let mut rect = GdkRectangle::default();
        unsafe { (fns.gdk_monitor_get_geometry)(mon, &mut rect) };
        let model_ptr = unsafe { (fns.gdk_monitor_get_model)(mon) };
        let model = if model_ptr.is_null() {
            format!("Monitor {}", idx + 1)
        } else {
            unsafe { CStr::from_ptr(model_ptr) }
                .to_string_lossy()
                .trim()
                .to_string()
        };
        let name = if model.is_empty() {
            format!("Display {} ({}x{})", idx + 1, rect.width, rect.height)
        } else {
            format!("{model} ({}x{})", rect.width, rect.height)
        };
        let is_primary = unsafe { (fns.gdk_monitor_is_primary)(mon) != 0 };
        out.push(DisplayMonitorInfo {
            index: idx as usize,
            name,
            x: rect.x,
            y: rect.y,
            width: rect.width,
            height: rect.height,
            is_primary,
        });
    }
    out
}

struct ChildWindow {
    win: *mut c_void,
    webview: *mut c_void,
    fullscreen: bool,
    monitor_index: Option<usize>,
    url: String,
}

struct HostRuntime {
    fns: GtkFns,
    operator_win: *mut c_void,
    icon_path: Option<PathBuf>,
    children: HashMap<NativeWindowKind, ChildWindow>,
    cmd_rx: Receiver<WindowManagerCommand>,
}

fn child_defaults(kind: NativeWindowKind) -> (&'static str, c_int, c_int, GdkRgba) {
    match kind {
        NativeWindowKind::Projector => (
            "GloryCast Presentation",
            960,
            540,
            GdkRgba {
                red: 0.0,
                green: 0.0,
                blue: 0.0,
                alpha: 1.0,
            },
        ),
        NativeWindowKind::Stageview => (
            "GloryCast Monitor",
            1024,
            640,
            GdkRgba {
                red: 0.02,
                green: 0.03,
                blue: 0.06,
                alpha: 1.0,
            },
        ),
        NativeWindowKind::Aux => (
            "GloryCast AUX Presentation",
            960,
            540,
            GdkRgba {
                red: 0.0,
                green: 0.0,
                blue: 0.0,
                alpha: 1.0,
            },
        ),
        NativeWindowKind::Obs => (
            "GloryCast OBS Overlay Preview",
            960,
            540,
            GdkRgba {
                red: 0.07,
                green: 0.09,
                blue: 0.15,
                alpha: 1.0,
            },
        ),
        NativeWindowKind::Remote => (
            "GloryCast Phone Remote",
            430,
            820,
            GdkRgba {
                red: 0.0,
                green: 0.0,
                blue: 0.0,
                alpha: 1.0,
            },
        ),
    }
}

fn find_icon_path() -> Option<PathBuf> {
    let mut candidates = Vec::new();
    if let Ok(exe) = std::env::current_exe()
        && let Some(exe_dir) = exe.parent()
    {
        for rel in [
            "assets/glorycast.png",
            "assets/glorycast.svg",
            "../assets/glorycast.png",
            "../assets/glorycast.svg",
            "../../assets/glorycast.png",
            "../../assets/glorycast.svg",
        ] {
            candidates.push(exe_dir.join(rel));
        }
    }
    candidates.push(PathBuf::from("assets/glorycast.png"));
    candidates.push(PathBuf::from("assets/glorycast.svg"));
    if let Some(data_local) = dirs::data_local_dir() {
        candidates.push(data_local.join("icons/hicolor/256x256/apps/glorycast.png"));
        candidates.push(data_local.join("icons/hicolor/scalable/apps/glorycast.svg"));
    }
    if let Some(home) = dirs::home_dir() {
        candidates.push(home.join(".local/share/icons/hicolor/256x256/apps/glorycast.png"));
        candidates.push(home.join(".local/share/icons/hicolor/scalable/apps/glorycast.svg"));
    }
    candidates.push(PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../../assets/glorycast.png"));
    candidates.push(PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../../assets/glorycast.svg"));
    candidates.into_iter().find(|p| p.is_file())
}

unsafe fn apply_window_icon(fns: &GtkFns, win: *mut c_void, icon_path: Option<&Path>) -> bool {
    let Some(set_icon) = fns.gtk_window_set_icon_from_file else {
        return false;
    };
    let Some(path) = icon_path else {
        return false;
    };
    let Ok(c_path) = CString::new(path.to_string_lossy().as_bytes()) else {
        return false;
    };
    unsafe { set_icon(win, c_path.as_ptr(), ptr::null_mut()) != 0 }
}

unsafe fn create_webview_window(
    fns: &GtkFns,
    title: &str,
    url: &str,
    width: c_int,
    height: c_int,
    bg: GdkRgba,
    icon_path: Option<&Path>,
) -> (*mut c_void, *mut c_void) {
    unsafe {
        let win = (fns.gtk_window_new)(0);
        let c_title = CString::new(title).unwrap_or_default();
        (fns.gtk_window_set_title)(win, c_title.as_ptr());
        (fns.gtk_window_set_default_size)(win, width, height);
        if apply_window_icon(fns, win, icon_path)
            && title == "GloryCast"
            && let Some(path) = icon_path
        {
            tracing::info!("Loaded GloryCast window icon from {}", path.display());
        }

        let webview = (fns.webkit_web_view_new)();
        (fns.webkit_web_view_set_background_color)(webview, &bg);

        let settings = (fns.webkit_web_view_get_settings)(webview);
        if !settings.is_null() {
            (fns.webkit_settings_set_enable_javascript)(settings, 1);
            (fns.webkit_settings_set_media_playback_requires_user_gesture)(settings, 0);
            (fns.webkit_settings_set_media_playback_allows_inline)(settings, 1);
            (fns.webkit_settings_set_enable_fullscreen)(settings, 1);
            (fns.webkit_settings_set_javascript_can_open_windows_automatically)(settings, 0);
        }

        (fns.gtk_container_add)(win, webview);
        let c_url = CString::new(url).unwrap_or_default();
        (fns.webkit_web_view_load_uri)(webview, c_url.as_ptr());
        (win, webview)
    }
}

unsafe fn apply_window_placement(
    fns: &GtkFns,
    win: *mut c_void,
    monitor_index: Option<usize>,
    fullscreen: bool,
) {
    unsafe {
        let display = (fns.gdk_display_get_default)();
        let n_monitors = if display.is_null() {
            0
        } else {
            (fns.gdk_display_get_n_monitors)(display)
        };
        let clamped = monitor_index
            .map(|idx| idx.min((n_monitors.max(1) - 1) as usize) as c_int)
            .unwrap_or(0);

        if fullscreen {
            (fns.gtk_window_set_decorated)(win, 0);
            (fns.gtk_widget_show_all)(win);
            if !display.is_null() && n_monitors > 0 {
                let screen = (fns.gdk_display_get_default_screen)(display);
                if !screen.is_null() {
                    (fns.gtk_window_fullscreen_on_monitor)(win, screen, clamped);
                } else {
                    (fns.gtk_window_fullscreen)(win);
                }
            } else {
                (fns.gtk_window_fullscreen)(win);
            }
        } else {
            (fns.gtk_window_unfullscreen)(win);
            (fns.gtk_window_set_decorated)(win, 1);
            if !display.is_null() && n_monitors > 0 {
                let mon = (fns.gdk_display_get_monitor)(display, clamped);
                if !mon.is_null() {
                    let mut rect = GdkRectangle::default();
                    (fns.gdk_monitor_get_geometry)(mon, &mut rect);
                    (fns.gtk_window_move)(win, rect.x + 80, rect.y + 60);
                }
            }
            (fns.gtk_widget_show_all)(win);
        }
    }
}

unsafe fn open_or_update_child(
    runtime: &Rc<RefCell<HostRuntime>>,
    kind: NativeWindowKind,
    monitor_index: Option<usize>,
    fullscreen: bool,
    url: &str,
) {
    let (fns, operator_win, icon_path, already_open) = {
        let rt = runtime.borrow();
        (
            rt.fns,
            rt.operator_win,
            rt.icon_path.clone(),
            rt.children.contains_key(&kind),
        )
    };

    if already_open {
        let mut rt = runtime.borrow_mut();
        if let Some(child) = rt.children.get_mut(&kind) {
            if child.url != url {
                let c_url = CString::new(url).unwrap_or_default();
                unsafe { (fns.webkit_web_view_load_uri)(child.webview, c_url.as_ptr()) };
                child.url = url.to_string();
            }
            if child.fullscreen != fullscreen || child.monitor_index != monitor_index {
                child.fullscreen = fullscreen;
                child.monitor_index = monitor_index;
                unsafe { apply_window_placement(&fns, child.win, monitor_index, fullscreen) };
            }
            if kind != NativeWindowKind::Projector {
                unsafe { (fns.gtk_window_present)(child.win) };
            }
        }
        return;
    }

    let (title, w, h, bg) = child_defaults(kind);
    let (win, webview) =
        unsafe { create_webview_window(&fns, title, url, w, h, bg, icon_path.as_deref()) };

    let ctx = Box::into_raw(Box::new((kind, win, Rc::downgrade(runtime))));
    unsafe {
        (fns.g_signal_connect_data)(
            win,
            c"destroy".as_ptr(),
            on_child_destroy as *const c_void,
            ctx as *mut c_void,
            Some(drop_child_ctx),
            0,
        );
        apply_window_placement(&fns, win, monitor_index, fullscreen);
        if kind == NativeWindowKind::Projector && fullscreen && !operator_win.is_null() {
            // Keep operator window active so presenter can keep pressing Next/Prev keys seamlessly
            (fns.gtk_window_present)(operator_win);
        } else {
            (fns.gtk_window_present)(win);
        }
    }

    runtime.borrow_mut().children.insert(
        kind,
        ChildWindow {
            win,
            webview,
            fullscreen,
            monitor_index,
            url: url.to_string(),
        },
    );
}

unsafe fn close_child(runtime: &Rc<RefCell<HostRuntime>>, kind: NativeWindowKind) {
    let existing = runtime.borrow_mut().children.remove(&kind);
    if let Some(child) = existing {
        let fns = runtime.borrow().fns;
        unsafe { (fns.gtk_window_close)(child.win) };
    }
}

unsafe fn toggle_child_fullscreen(runtime: &Rc<RefCell<HostRuntime>>, kind: NativeWindowKind) {
    let fns = runtime.borrow().fns;
    let mut rt = runtime.borrow_mut();
    if let Some(child) = rt.children.get_mut(&kind) {
        child.fullscreen = !child.fullscreen;
        let full = child.fullscreen;
        let mon = child.monitor_index;
        unsafe { apply_window_placement(&fns, child.win, mon, full) };
    }
}

unsafe extern "C" fn poll_commands_cb(data: *mut c_void) -> GBoolean {
    let weak = unsafe { &*(data as *const Weak<RefCell<HostRuntime>>) };
    let Some(runtime) = weak.upgrade() else {
        return 0;
    };
    let mut cmds = Vec::new();
    {
        let rt = runtime.borrow();
        while let Ok(cmd) = rt.cmd_rx.try_recv() {
            cmds.push(cmd);
        }
    }
    for cmd in cmds {
        unsafe {
            match cmd {
                WindowManagerCommand::Open {
                    kind,
                    monitor_index,
                    fullscreen,
                    url,
                } => open_or_update_child(&runtime, kind, monitor_index, fullscreen, &url),
                WindowManagerCommand::Close { kind } => close_child(&runtime, kind),
                WindowManagerCommand::ToggleFullscreen { kind } => {
                    toggle_child_fullscreen(&runtime, kind)
                }
            }
        }
    }
    1
}

unsafe extern "C" fn on_operator_destroy(_widget: *mut c_void, data: *mut c_void) {
    let weak = unsafe { &*(data as *const Weak<RefCell<HostRuntime>>) };
    if let Some(runtime) = weak.upgrade() {
        let fns = runtime.borrow().fns;
        unsafe { (fns.gtk_main_quit)() };
    }
}

unsafe extern "C" fn drop_weak_runtime(data: *mut c_void, _closure: *mut c_void) {
    if !data.is_null() {
        unsafe {
            drop(Box::from_raw(data as *mut Weak<RefCell<HostRuntime>>));
        }
    }
}

type ChildDestroyTuple = (NativeWindowKind, *mut c_void, Weak<RefCell<HostRuntime>>);

unsafe extern "C" fn on_child_destroy(_widget: *mut c_void, data: *mut c_void) {
    let tuple = unsafe { &*(data as *const ChildDestroyTuple) };
    if let Some(runtime) = tuple.2.upgrade() {
        let mut rt = runtime.borrow_mut();
        if rt.children.get(&tuple.0).is_some_and(|c| c.win == tuple.1) {
            rt.children.remove(&tuple.0);
        }
    }
}

unsafe extern "C" fn drop_child_ctx(data: *mut c_void, _closure: *mut c_void) {
    if !data.is_null() {
        unsafe {
            drop(Box::from_raw(data as *mut ChildDestroyTuple));
        }
    }
}
