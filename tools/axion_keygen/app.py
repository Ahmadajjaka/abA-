#!/usr/bin/env python3
"""
AXION ERP — Offline License Generator Desktop Application (Tkinter / ttk).

Runs 100% locally from a single folder with zero server required.
Stores the ECDSA P-256 private key and customer/license registry inside an
AES-256-GCM encrypted vault locked by the owner's password.

Supports packaging into a standalone Windows EXE using PyInstaller (`build_exe.bat`).
"""

from __future__ import annotations

import sys
import tkinter as tk
from pathlib import Path
from tkinter import filedialog, messagebox, ttk
from typing import Any

# Ensure local sibling import works both directly and when frozen with PyInstaller
APP_DIR = Path(sys.executable).resolve().parent if getattr(sys, "frozen", False) else Path(__file__).resolve().parent
if str(APP_DIR) not in sys.path:
    sys.path.insert(0, str(APP_DIR))

from vault_core import (  # noqa: E402
    DEFAULT_PUBLIC_KEY_FILENAME,
    DEFAULT_VAULT_FILENAME,
    EDITION_MODULES,
    HAS_CRYPTOGRAPHY,
    AxionOwnerVault,
    VaultAuthError,
    VaultError,
    VaultLockedError,
    atomic_write_bytes,
    build_axlic_content,
    evaluate_password_strength,
    parse_axreq_code,
    verify_ax1_token,
)

# Color tokens aligned with AXION ERP visual identity
BG_DARK = "#0F172A"
SURFACE_DARK = "#1E293B"
BORDER_DARK = "#334155"
TEXT_LIGHT = "#F8FAFC"
MUTED_LIGHT = "#94A3B8"

BG_LIGHT = "#F8FAFC"
CARD_LIGHT = "#FFFFFF"
BORDER_LIGHT = "#E2E8F0"
TEXT_DARK = "#0F172A"
MUTED_DARK = "#475569"

ACCENT = "#4F46E5"
ACCENT_HOVER = "#4338CA"
SUCCESS = "#15803D"
WARNING = "#B45309"
DANGER = "#B91C1C"

UI_FONT = ("Segoe UI", 10)
UI_FONT_BOLD = ("Segoe UI", 10, "bold")
TITLE_FONT = ("Segoe UI", 14, "bold")
MONO_FONT = ("Consolas", 10)

STATUS_LABELS_AR = {
    "Active": "نشط",
    "Suspended": "موقوف",
    "Revoked": "ملغى",
}


class AxionKeygenApp(tk.Tk):
    def __init__(self) -> None:
        super().__init__()
        self.title("AXION ERP — مولد التراخيص المحلي")
        self.geometry("1120x740")
        self.minsize(960, 640)
        self.configure(bg=BG_DARK)

        self.vault_path = APP_DIR / DEFAULT_VAULT_FILENAME
        self.vault: AxionOwnerVault | None = None
        self.last_issued: dict[str, Any] | None = None

        self._configure_styles()
        self.protocol("WM_DELETE_WINDOW", self._on_close)

        if self.vault_path.exists():
            self._show_unlock_screen()
        else:
            self._show_setup_screen()

    def _configure_styles(self) -> None:
        style = ttk.Style(self)
        try:
            style.theme_use("clam")
        except tk.TclError:
            pass

        style.configure("TNotebook", background=BG_LIGHT, borderwidth=0)
        style.configure(
            "TNotebook.Tab",
            padding=(16, 9),
            font=UI_FONT_BOLD,
            background="#E2E8F0",
            foreground=MUTED_DARK,
        )
        style.map(
            "TNotebook.Tab",
            background=[("selected", CARD_LIGHT)],
            foreground=[("selected", ACCENT)],
        )
        style.configure(
            "Axion.Treeview",
            font=MONO_FONT,
            rowheight=32,
            background=CARD_LIGHT,
            fieldbackground=CARD_LIGHT,
            foreground=TEXT_DARK,
            bordercolor=BORDER_LIGHT,
            borderwidth=1,
        )
        style.configure(
            "Axion.Treeview.Heading",
            font=UI_FONT_BOLD,
            background="#F1F5F9",
            foreground=TEXT_DARK,
            padding=(6, 6),
        )
        style.map("Axion.Treeview", background=[("selected", "#E0E7FF")], foreground=[("selected", TEXT_DARK)])

    def _clear_root(self) -> None:
        for child in self.winfo_children():
            child.destroy()

    def _on_close(self) -> None:
        if self.vault is not None:
            self.vault.wipe_memory()
            self.vault = None
        self.destroy()

    def _lock_vault(self) -> None:
        if self.vault is not None:
            self.vault.wipe_memory()
            self.vault = None
        self.last_issued = None
        self._show_unlock_screen()

    # ------------------------------------------------------------------
    # Screen 1A: First-Run Encrypted Vault Setup
    # ------------------------------------------------------------------
    def _show_setup_screen(self) -> None:
        self._clear_root()
        self.configure(bg=BG_DARK)

        container = tk.Frame(self, bg=BG_DARK)
        container.pack(expand=True, fill="both", padx=32, pady=32)

        card = tk.Frame(container, bg=SURFACE_DARK, highlightbackground=BORDER_DARK, highlightthickness=1, padx=32, pady=28)
        card.place(relx=0.5, rely=0.5, anchor="center", width=560)

        tk.Label(card, text="AXION ERP — تهيئة خزنة المالك", font=TITLE_FONT, fg=TEXT_LIGHT, bg=SURFACE_DARK, anchor="e").pack(fill="x")
        tk.Label(
            card,
            text="لأول تشغيل: عيّن كلمة مرور قوية لحماية المفتاح الخاص وسجل التراخيص داخل خزنة مشفرة في نفس المجلد.",
            font=UI_FONT,
            fg=MUTED_LIGHT,
            bg=SURFACE_DARK,
            wraplength=490,
            justify="right",
            anchor="e",
        ).pack(fill="x", pady=(6, 16))

        if not HAS_CRYPTOGRAPHY:
            tk.Label(
                card,
                text="تنبيه: مكتبة cryptography غير مثبتة حالياً؛ يُفضّل تثبيتها لضمان تشفير AES-256-GCM وبناء ملف EXE مستقل.",
                font=("Segoe UI", 9),
                fg="#FCD34D",
                bg="#451A03",
                wraplength=490,
                justify="right",
                padx=10,
                pady=8,
            ).pack(fill="x", pady=(0, 14))

        tk.Label(card, text="كلمة مرور المالك الجديدة (8 أحرف على الأقل)", font=UI_FONT_BOLD, fg=TEXT_LIGHT, bg=SURFACE_DARK, anchor="e").pack(fill="x")
        pw_var = tk.StringVar()
        pw_entry = tk.Entry(card, textvariable=pw_var, show="•", font=UI_FONT, bg="#0F172A", fg=TEXT_LIGHT, insertbackground=TEXT_LIGHT, relief="flat", highlightbackground=BORDER_DARK, highlightthickness=1)
        pw_entry.pack(fill="x", ipady=8, pady=(4, 4))

        strength_lbl = tk.Label(card, text="قوة كلمة المرور: —", font=("Segoe UI", 9), fg=MUTED_LIGHT, bg=SURFACE_DARK, anchor="e")
        strength_lbl.pack(fill="x", pady=(0, 10))

        def _update_strength(*_args: object) -> None:
            val = pw_var.get()
            if not val:
                strength_lbl.config(text="قوة كلمة المرور: —", fg=MUTED_LIGHT)
                return
            label, score = evaluate_password_strength(val)
            color = "#FCA5A5" if score <= 1 else "#FCD34D" if score == 2 else "#86EFAC"
            strength_lbl.config(text=f"قوة كلمة المرور: {label}", fg=color)

        pw_var.trace_add("write", _update_strength)

        tk.Label(card, text="تأكيد كلمة المرور", font=UI_FONT_BOLD, fg=TEXT_LIGHT, bg=SURFACE_DARK, anchor="e").pack(fill="x")
        confirm_var = tk.StringVar()
        confirm_entry = tk.Entry(card, textvariable=confirm_var, show="•", font=UI_FONT, bg="#0F172A", fg=TEXT_LIGHT, insertbackground=TEXT_LIGHT, relief="flat", highlightbackground=BORDER_DARK, highlightthickness=1)
        confirm_entry.pack(fill="x", ipady=8, pady=(4, 14))

        key_mode = tk.StringVar(value="generate")
        import_path_var = tk.StringVar()

        mode_frame = tk.Frame(card, bg=SURFACE_DARK)
        mode_frame.pack(fill="x", pady=(0, 8))
        tk.Radiobutton(
            mode_frame,
            text="توليد زوج مفاتيح ECDSA P-256 جديد (موصى به)",
            variable=key_mode,
            value="generate",
            font=UI_FONT,
            fg=TEXT_LIGHT,
            bg=SURFACE_DARK,
            selectcolor=BG_DARK,
            activebackground=SURFACE_DARK,
            activeforeground=TEXT_LIGHT,
            anchor="e",
        ).pack(fill="x")
        tk.Radiobutton(
            mode_frame,
            text="استيراد ملف مفتاح خاص موجود (private_key.pem)",
            variable=key_mode,
            value="import",
            font=UI_FONT,
            fg=TEXT_LIGHT,
            bg=SURFACE_DARK,
            selectcolor=BG_DARK,
            activebackground=SURFACE_DARK,
            activeforeground=TEXT_LIGHT,
            anchor="e",
        ).pack(fill="x", pady=(4, 0))

        import_row = tk.Frame(card, bg=SURFACE_DARK)
        import_row.pack(fill="x", pady=(4, 12))
        import_entry = tk.Entry(import_row, textvariable=import_path_var, font=("Consolas", 9), bg="#0F172A", fg=MUTED_LIGHT, relief="flat", highlightbackground=BORDER_DARK, highlightthickness=1)
        import_entry.pack(side="right", fill="x", expand=True, ipady=6, padx=(6, 0))

        def _pick_pem() -> None:
            path = filedialog.askopenfilename(
                title="اختر ملف المفتاح الخاص PEM",
                filetypes=[("PEM Files", "*.pem"), ("All Files", "*.*")],
            )
            if path:
                import_path_var.set(path)
                key_mode.set("import")

        tk.Button(import_row, text="اختيار ملف...", command=_pick_pem, font=UI_FONT, bg=BORDER_DARK, fg=TEXT_LIGHT, relief="flat", padx=12, pady=5, cursor="hand2").pack(side="left")

        err_lbl = tk.Label(card, text="", font=("Segoe UI", 9, "bold"), fg="#FCA5A5", bg=SURFACE_DARK, wraplength=490, justify="right", anchor="e")
        err_lbl.pack(fill="x", pady=(0, 8))

        def _create_vault() -> None:
            err_lbl.config(text="")
            pw = pw_var.get()
            if len(pw) < 8:
                err_lbl.config(text="يجب أن تتكون كلمة مرور المالك من 8 أحرف على الأقل.")
                return
            if pw != confirm_var.get():
                err_lbl.config(text="كلمتا المرور غير متطابقتين.")
                return
            import_pem: str | None = None
            if key_mode.get() == "import":
                p = Path(import_path_var.get().strip())
                if not p.exists():
                    err_lbl.config(text="يرجى تحديد ملف مفتاح خاص صالح للاستيراد.")
                    return
                import_pem = p.read_text(encoding="utf-8")
            try:
                vault = AxionOwnerVault.create_new(
                    self.vault_path,
                    pw,
                    import_private_pem=import_pem,
                    overwrite=False,
                )
                pub_path = vault.export_public_key_file()
                self.vault = vault
                messagebox.showinfo(
                    "تم إنشاء الخزنة المشفرة",
                    f"تم إنشاء الخزنة وحفظ المفتاح العام بنجاح:\n\n"
                    f"الخزنة المشفرة: {self.vault_path.name}\n"
                    f"المفتاح العام (لنسخه للعملاء/التطبيق): {pub_path.name}\n\n"
                    f"تذكّر: لا تُرسِل ملف الخزنة أو كلمة المرور إلى أي عميل.",
                )
                self._show_main_workspace()
            except VaultError as exc:
                err_lbl.config(text=str(exc))

        tk.Button(
            card,
            text="إنشاء الخزنة المشفرة وبدء العمل",
            command=_create_vault,
            font=UI_FONT_BOLD,
            bg=ACCENT,
            activebackground=ACCENT_HOVER,
            fg="#FFFFFF",
            activeforeground="#FFFFFF",
            relief="flat",
            pady=10,
            cursor="hand2",
        ).pack(fill="x", pady=(6, 0))

        confirm_entry.bind("<Return>", lambda _e: _create_vault())
        pw_entry.focus_set()

    # ------------------------------------------------------------------
    # Screen 1B: Vault Unlock Screen
    # ------------------------------------------------------------------
    def _show_unlock_screen(self) -> None:
        self._clear_root()
        self.configure(bg=BG_DARK)

        card = tk.Frame(self, bg=SURFACE_DARK, highlightbackground=BORDER_DARK, highlightthickness=1, padx=32, pady=30)
        card.place(relx=0.5, rely=0.5, anchor="center", width=460)

        tk.Label(card, text="AXION ERP", font=("Segoe UI", 16, "bold"), fg="#818CF8", bg=SURFACE_DARK, anchor="e").pack(fill="x")
        tk.Label(card, text="فتح خزنة مولد التراخيص", font=TITLE_FONT, fg=TEXT_LIGHT, bg=SURFACE_DARK, anchor="e").pack(fill="x", pady=(2, 6))
        tk.Label(
            card,
            text=f"الملف النشط: {self.vault_path.name}",
            font=("Consolas", 9),
            fg=MUTED_LIGHT,
            bg=SURFACE_DARK,
            anchor="e",
        ).pack(fill="x", pady=(0, 18))

        tk.Label(card, text="كلمة مرور المالك", font=UI_FONT_BOLD, fg=TEXT_LIGHT, bg=SURFACE_DARK, anchor="e").pack(fill="x")
        pw_var = tk.StringVar()
        show_var = tk.BooleanVar(value=False)
        pw_entry = tk.Entry(card, textvariable=pw_var, show="•", font=UI_FONT, bg="#0F172A", fg=TEXT_LIGHT, insertbackground=TEXT_LIGHT, relief="flat", highlightbackground=BORDER_DARK, highlightthickness=1)
        pw_entry.pack(fill="x", ipady=9, pady=(4, 6))

        def _toggle_show() -> None:
            pw_entry.config(show="" if show_var.get() else "•")

        tk.Checkbutton(
            card,
            text="إظهار كلمة المرور",
            variable=show_var,
            command=_toggle_show,
            font=("Segoe UI", 9),
            fg=MUTED_LIGHT,
            bg=SURFACE_DARK,
            selectcolor=BG_DARK,
            activebackground=SURFACE_DARK,
            activeforeground=TEXT_LIGHT,
            anchor="e",
        ).pack(fill="x", pady=(0, 12))

        err_lbl = tk.Label(card, text="", font=("Segoe UI", 9, "bold"), fg="#FCA5A5", bg=SURFACE_DARK, wraplength=390, justify="right", anchor="e")
        err_lbl.pack(fill="x", pady=(0, 8))

        lock_wait = AxionOwnerVault.check_lockout(self.vault_path)
        if lock_wait > 0:
            err_lbl.config(text=f"الفتح مقفل مؤقتاً بسبب محاولات خاطئة. انتظر {lock_wait} ثانية.")

        def _unlock() -> None:
            err_lbl.config(text="")
            try:
                self.vault = AxionOwnerVault.unlock(self.vault_path, pw_var.get())
                pw_var.set("")
                self._show_main_workspace()
            except (VaultLockedError, VaultAuthError, VaultError) as exc:
                err_lbl.config(text=str(exc))

        tk.Button(
            card,
            text="فك التشفير والدخول",
            command=_unlock,
            font=UI_FONT_BOLD,
            bg=ACCENT,
            activebackground=ACCENT_HOVER,
            fg="#FFFFFF",
            activeforeground="#FFFFFF",
            relief="flat",
            pady=10,
            cursor="hand2",
        ).pack(fill="x", pady=(4, 12))

        def _open_other_vault() -> None:
            chosen = filedialog.askopenfilename(
                title="اختر ملف خزنة المالك المشفرة",
                filetypes=[("Encrypted Vault", "*.enc"), ("All Files", "*.*")],
            )
            if chosen:
                self.vault_path = Path(chosen)
                self._show_unlock_screen()

        tk.Button(
            card,
            text="اختيار ملف خزنة آخر...",
            command=_open_other_vault,
            font=("Segoe UI", 9),
            bg=SURFACE_DARK,
            fg=MUTED_LIGHT,
            relief="flat",
            cursor="hand2",
        ).pack(anchor="e")

        pw_entry.bind("<Return>", lambda _e: _unlock())
        pw_entry.focus_set()

    # ------------------------------------------------------------------
    # Screen 2: Main Unlocked Workspace
    # ------------------------------------------------------------------
    def _show_main_workspace(self) -> None:
        assert self.vault is not None
        self._clear_root()
        self.configure(bg=BG_LIGHT)

        # Header
        header = tk.Frame(self, bg=BG_DARK, height=62, padx=24)
        header.pack(fill="x")
        header.pack_propagate(False)

        tk.Label(
            header,
            text="AXION ERP — مولد التراخيص المحلي",
            font=TITLE_FONT,
            fg=TEXT_LIGHT,
            bg=BG_DARK,
        ).pack(side="right", pady=14)

        actions_frame = tk.Frame(header, bg=BG_DARK)
        actions_frame.pack(side="left", pady=14)
        tk.Button(
            actions_frame,
            text="قفل الخزنة الآن",
            command=self._lock_vault,
            font=UI_FONT_BOLD,
            bg=DANGER,
            fg="#FFFFFF",
            relief="flat",
            padx=14,
            pady=5,
            cursor="hand2",
        ).pack(side="left")

        tk.Label(
            actions_frame,
            text=f"بصمة المفتاح العام: {self.vault.public_fingerprint[:16]}…",
            font=("Consolas", 9),
            fg=MUTED_LIGHT,
            bg=BG_DARK,
            padx=14,
        ).pack(side="left")

        # Main Tabs
        notebook = ttk.Notebook(self)
        notebook.pack(fill="both", expand=True, padx=18, pady=16)

        tab_issue = tk.Frame(notebook, bg=BG_LIGHT, padx=16, pady=16)
        tab_registry = tk.Frame(notebook, bg=BG_LIGHT, padx=16, pady=16)
        tab_verify = tk.Frame(notebook, bg=BG_LIGHT, padx=16, pady=16)
        tab_security = tk.Frame(notebook, bg=BG_LIGHT, padx=16, pady=16)

        notebook.add(tab_issue, text="  إصدار ترخيص جديد  ")
        notebook.add(tab_registry, text="  سجل العملاء والتراخيص  ")
        notebook.add(tab_verify, text="  فحص التوقيع والمفتاح العام  ")
        notebook.add(tab_security, text="  إعدادات الخزنة والأمان  ")

        self._build_issue_tab(tab_issue)
        self._build_registry_tab(tab_registry)
        self._build_verify_tab(tab_verify)
        self._build_security_tab(tab_security)

    # --- Tab 1: Issue New License ---
    def _build_issue_tab(self, parent: tk.Frame) -> None:
        parent.columnconfigure(0, weight=1)
        parent.columnconfigure(1, weight=1)
        parent.rowconfigure(0, weight=1)

        # Output / Preview Column (Left)
        out_card = tk.Frame(parent, bg=CARD_LIGHT, highlightbackground=BORDER_LIGHT, highlightthickness=1, padx=20, pady=18)
        out_card.grid(row=0, column=0, sticky="nsew", padx=(0, 10))

        tk.Label(out_card, text="رمز وملف الترخيص المُصدر (.axlic)", font=TITLE_FONT, fg=TEXT_DARK, bg=CARD_LIGHT, anchor="e").pack(fill="x")
        issue_status = tk.Label(out_card, text="لم يُصدر أي ترخيص في هذه الجلسة بعد.", font=UI_FONT, fg=MUTED_DARK, bg=CARD_LIGHT, anchor="e", wraplength=440, justify="right")
        issue_status.pack(fill="x", pady=(6, 12))

        token_box = tk.Text(out_card, height=11, font=("Consolas", 9), bg="#F8FAFC", fg=TEXT_DARK, wrap="char", relief="flat", highlightbackground=BORDER_LIGHT, highlightthickness=1, padx=10, pady=10)
        token_box.pack(fill="both", expand=True)

        btn_row = tk.Frame(out_card, bg=CARD_LIGHT)
        btn_row.pack(fill="x", pady=(14, 0))

        def _copy_token() -> None:
            raw = token_box.get("1.0", "end").strip()
            if not raw:
                return
            self.clipboard_clear()
            self.clipboard_append(raw)
            issue_status.config(text="تم نسخ رمز الترخيص AX1 إلى الحافظة.", fg=SUCCESS)

        def _save_axlic() -> None:
            if not self.last_issued:
                messagebox.showinfo("تنبيه", "أصدر ترخيصاً أولاً قبل حفظ الملف.")
                return
            lic_id = self.last_issued["licenseId"]
            save_path = filedialog.asksaveasfilename(
                title="حفظ ملف ترخيص AXION ERP",
                initialfile=f"{lic_id}.axlic",
                defaultextension=".axlic",
                filetypes=[("AXION License", "*.axlic"), ("JSON", "*.json")],
            )
            if not save_path:
                return
            content = build_axlic_content(lic_id, self.last_issued["rawToken"])
            atomic_write_bytes(Path(save_path), content.encode("utf-8"), restricted=False)
            issue_status.config(text=f"تم حفظ ملف الترخيص بنجاح: {Path(save_path).name}", fg=SUCCESS)

        tk.Button(btn_row, text="حفظ ملف (.axlic)", command=_save_axlic, font=UI_FONT_BOLD, bg=ACCENT, fg="#FFFFFF", relief="flat", padx=16, pady=8, cursor="hand2").pack(side="right", padx=(8, 0))
        tk.Button(btn_row, text="نسخ رمز AX1", command=_copy_token, font=UI_FONT_BOLD, bg="#E2E8F0", fg=TEXT_DARK, relief="flat", padx=16, pady=8, cursor="hand2").pack(side="right")

        # Form Column (Right)
        form_card = tk.Frame(parent, bg=CARD_LIGHT, highlightbackground=BORDER_LIGHT, highlightthickness=1, padx=20, pady=18)
        form_card.grid(row=0, column=1, sticky="nsew", padx=(10, 0))

        tk.Label(form_card, text="بيانات ترخيص العميل", font=TITLE_FONT, fg=TEXT_DARK, bg=CARD_LIGHT, anchor="e").pack(fill="x", pady=(0, 10))

        # AXREQ1 helper
        tk.Label(form_card, text="استيراد كود طلب التفعيل (اختياري — AXREQ1...)", font=UI_FONT_BOLD, fg=MUTED_DARK, bg=CARD_LIGHT, anchor="e").pack(fill="x")
        req_row = tk.Frame(form_card, bg=CARD_LIGHT)
        req_row.pack(fill="x", pady=(3, 10))
        req_var = tk.StringVar()
        tk.Entry(req_row, textvariable=req_var, font=MONO_FONT, bg="#F8FAFC", relief="flat", highlightbackground=BORDER_LIGHT, highlightthickness=1).pack(side="right", fill="x", expand=True, ipady=6, padx=(6, 0))

        cust_var = tk.StringVar()
        fp_var = tk.StringVar()
        edition_var = tk.StringVar(value="Enterprise")
        max_ver_var = tk.StringVar(value="1.9.9")
        notes_var = tk.StringVar()

        def _decode_req() -> None:
            try:
                parsed = parse_axreq_code(req_var.get())
                if parsed["fp"]:
                    fp_var.set(parsed["fp"])
                if parsed["company"] and not cust_var.get().strip():
                    cust_var.set(parsed["company"])
                issue_status.config(text=f"تمت قراءة طلب التفعيل للبصمة {parsed['fp']}.", fg=SUCCESS)
            except VaultError as exc:
                messagebox.showerror("خطأ في كود الطلب", str(exc))

        tk.Button(req_row, text="قراءة الطلب", command=_decode_req, font=UI_FONT, bg="#E2E8F0", fg=TEXT_DARK, relief="flat", padx=10, pady=5, cursor="hand2").pack(side="left")

        tk.Label(form_card, text="اسم العميل / المنشأة *", font=UI_FONT_BOLD, fg=TEXT_DARK, bg=CARD_LIGHT, anchor="e").pack(fill="x")
        tk.Entry(form_card, textvariable=cust_var, font=UI_FONT, justify="right", bg="#FFFFFF", relief="flat", highlightbackground=BORDER_LIGHT, highlightthickness=1).pack(fill="x", ipady=7, pady=(3, 10))

        tk.Label(form_card, text="بصمة جهاز العميل (AX-DEV-...) *", font=UI_FONT_BOLD, fg=TEXT_DARK, bg=CARD_LIGHT, anchor="e").pack(fill="x")
        tk.Entry(form_card, textvariable=fp_var, font=MONO_FONT, bg="#FFFFFF", relief="flat", highlightbackground=BORDER_LIGHT, highlightthickness=1).pack(fill="x", ipady=7, pady=(3, 10))

        grid_row = tk.Frame(form_card, bg=CARD_LIGHT)
        grid_row.pack(fill="x", pady=(0, 8))
        grid_row.columnconfigure(0, weight=1)
        grid_row.columnconfigure(1, weight=1)

        ed_frame = tk.Frame(grid_row, bg=CARD_LIGHT)
        ed_frame.grid(row=0, column=1, sticky="ew", padx=(8, 0))
        tk.Label(ed_frame, text="الباقة", font=UI_FONT_BOLD, fg=TEXT_DARK, bg=CARD_LIGHT, anchor="e").pack(fill="x")
        ed_combo = ttk.Combobox(ed_frame, textvariable=edition_var, values=list(EDITION_MODULES.keys()), state="readonly", font=UI_FONT)
        ed_combo.pack(fill="x", ipady=4, pady=(3, 0))

        ver_frame = tk.Frame(grid_row, bg=CARD_LIGHT)
        ver_frame.grid(row=0, column=0, sticky="ew", padx=(0, 8))
        tk.Label(ver_frame, text="أقصى إصدار مسموح به", font=UI_FONT_BOLD, fg=TEXT_DARK, bg=CARD_LIGHT, anchor="e").pack(fill="x")
        tk.Entry(ver_frame, textvariable=max_ver_var, font=MONO_FONT, bg="#FFFFFF", relief="flat", highlightbackground=BORDER_LIGHT, highlightthickness=1).pack(fill="x", ipady=7, pady=(3, 0))

        modules_lbl = tk.Label(form_card, text="", font=("Segoe UI", 9), fg=MUTED_DARK, bg=CARD_LIGHT, anchor="e", wraplength=440, justify="right")
        modules_lbl.pack(fill="x", pady=(2, 10))

        def _update_modules_preview(*_args: object) -> None:
            mods = EDITION_MODULES.get(edition_var.get(), [])
            modules_lbl.config(text="الوحدات المفعّلة: " + "، ".join(mods))

        edition_var.trace_add("write", _update_modules_preview)
        _update_modules_preview()

        tk.Label(form_card, text="ملاحظات إدارية (رقم العقد / الدفع)", font=UI_FONT_BOLD, fg=TEXT_DARK, bg=CARD_LIGHT, anchor="e").pack(fill="x")
        tk.Entry(form_card, textvariable=notes_var, font=UI_FONT, justify="right", bg="#FFFFFF", relief="flat", highlightbackground=BORDER_LIGHT, highlightthickness=1).pack(fill="x", ipady=7, pady=(3, 14))

        def _issue() -> None:
            assert self.vault is not None
            try:
                rec = self.vault.issue_license(
                    customer_name=cust_var.get(),
                    edition=edition_var.get(),
                    device_fingerprint=fp_var.get(),
                    maximum_supported_version=max_ver_var.get(),
                    notes=notes_var.get(),
                )
                self.last_issued = rec
                token_box.delete("1.0", "end")
                token_box.insert("1.0", rec["rawToken"])
                issue_status.config(
                    text=f"تم إصدار وتوقيع الترخيص {rec['licenseId']} للعميل {rec['customerName']}.",
                    fg=SUCCESS,
                )
                self._refresh_registry()
                self._refresh_events()
                req_var.set("")
                cust_var.set("")
                fp_var.set("")
                notes_var.set("")
            except VaultError as exc:
                messagebox.showerror("تعذر الإصدار", str(exc))

        tk.Button(
            form_card,
            text="توقيع وإصدار الترخيص الدائم",
            command=_issue,
            font=UI_FONT_BOLD,
            bg=ACCENT,
            activebackground=ACCENT_HOVER,
            fg="#FFFFFF",
            relief="flat",
            pady=10,
            cursor="hand2",
        ).pack(fill="x")

    # --- Tab 2: Encrypted Customer & License Registry ---
    def _build_registry_tab(self, parent: tk.Frame) -> None:
        toolbar = tk.Frame(parent, bg=BG_LIGHT)
        toolbar.pack(fill="x", pady=(0, 10))

        self.search_var = tk.StringVar()
        self.filter_status_var = tk.StringVar(value="ALL")
        self.filter_edition_var = tk.StringVar(value="ALL")

        tk.Label(toolbar, text="بحث:", font=UI_FONT_BOLD, fg=TEXT_DARK, bg=BG_LIGHT).pack(side="right", padx=(8, 4))
        search_entry = tk.Entry(toolbar, textvariable=self.search_var, font=UI_FONT, width=28, justify="right", bg="#FFFFFF", relief="flat", highlightbackground=BORDER_LIGHT, highlightthickness=1)
        search_entry.pack(side="right", ipady=5, padx=(0, 12))

        ttk.Combobox(toolbar, textvariable=self.filter_status_var, values=["ALL", "Active", "Suspended", "Revoked"], state="readonly", width=11, font=UI_FONT).pack(side="right", padx=(0, 8))
        ttk.Combobox(toolbar, textvariable=self.filter_edition_var, values=["ALL", "Starter", "Commercial", "Enterprise"], state="readonly", width=12, font=UI_FONT).pack(side="right", padx=(0, 8))

        def _export_csv() -> None:
            assert self.vault is not None
            path = filedialog.asksaveasfilename(title="تصدير السجل بصيغة CSV", initialfile="axion_licenses_registry.csv", defaultextension=".csv", filetypes=[("CSV", "*.csv")])
            if path:
                self.vault.export_registry_csv(Path(path))
                messagebox.showinfo("تم التصدير", "تم تصدير سجل العملاء والتراخيص بنجاح (CSV داعم للعربية).")

        def _export_json() -> None:
            assert self.vault is not None
            path = filedialog.asksaveasfilename(title="تصدير السجل بصيغة JSON (دون المفتاح الخاص)", initialfile="axion_licenses_registry.json", defaultextension=".json", filetypes=[("JSON", "*.json")])
            if path:
                self.vault.export_registry_json(Path(path))
                messagebox.showinfo("تم التصدير", "تم تصدير السجل بصيغة JSON بأمان دون تضمين المفتاح الخاص.")

        tk.Button(toolbar, text="تصدير CSV", command=_export_csv, font=UI_FONT, bg="#E2E8F0", fg=TEXT_DARK, relief="flat", padx=12, pady=5, cursor="hand2").pack(side="left", padx=(0, 6))
        tk.Button(toolbar, text="تصدير JSON", command=_export_json, font=UI_FONT, bg="#E2E8F0", fg=TEXT_DARK, relief="flat", padx=12, pady=5, cursor="hand2").pack(side="left")

        table_wrap = tk.Frame(parent, bg=CARD_LIGHT, highlightbackground=BORDER_LIGHT, highlightthickness=1)
        table_wrap.pack(fill="both", expand=True)

        cols = ("issued", "status", "maxVer", "device", "edition", "customer", "licenseId")
        self.tree = ttk.Treeview(table_wrap, columns=cols, show="headings", style="Axion.Treeview", selectmode="browse")
        headers = {
            "licenseId": ("رقم الترخيص", 150),
            "customer": ("العميل / المنشأة", 210),
            "edition": ("الباقة", 105),
            "device": ("بصمة الجهاز", 160),
            "maxVer": ("أقصى إصدار", 95),
            "status": ("الحالة", 85),
            "issued": ("تاريخ الإصدار", 115),
        }
        for key, (label, width) in headers.items():
            self.tree.heading(key, text=label)
            self.tree.column(key, width=width, anchor="center")

        sb = ttk.Scrollbar(table_wrap, orient="vertical", command=self.tree.yview)
        self.tree.configure(yscrollcommand=sb.set)
        self.tree.pack(side="right", fill="both", expand=True)
        sb.pack(side="left", fill="y")

        self.registry_summary_lbl = tk.Label(parent, text="", font=("Segoe UI", 9), fg=MUTED_DARK, bg=BG_LIGHT, anchor="e")
        self.registry_summary_lbl.pack(fill="x", pady=(6, 6))

        act_bar = tk.Frame(parent, bg=BG_LIGHT)
        act_bar.pack(fill="x")

        def _selected_id() -> str | None:
            sel = self.tree.selection()
            if not sel:
                messagebox.showinfo("تنبيه", "اختر ترخيصاً من الجدول أولاً.")
                return None
            return str(self.tree.item(sel[0], "values")[6])

        def _save_record_file(rec: dict[str, Any]) -> None:
            save_path = filedialog.asksaveasfilename(
                title="حفظ ملف الترخيص المُحدّث (.axlic)",
                initialfile=f"{rec['licenseId']}.axlic",
                defaultextension=".axlic",
                filetypes=[("AXION License", "*.axlic"), ("JSON", "*.json")],
            )
            if save_path:
                atomic_write_bytes(
                    Path(save_path),
                    build_axlic_content(rec["licenseId"], rec["rawToken"]).encode("utf-8"),
                    restricted=False,
                )

        def _do_reissue() -> None:
            assert self.vault is not None
            lic_id = _selected_id()
            if not lic_id:
                return
            try:
                rec = self.vault.reissue_license(lic_id)
                self._refresh_registry()
                self._refresh_events()
                _save_record_file(rec)
                messagebox.showinfo("تمت إعادة الإصدار", f"تمت إعادة إصدار ملف الترخيص {lic_id} بنجاح.")
            except VaultError as exc:
                messagebox.showerror("خطأ", str(exc))

        def _do_transfer() -> None:
            assert self.vault is not None
            lic_id = _selected_id()
            if not lic_id:
                return
            dlg = tk.Toplevel(self)
            dlg.title(f"نقل الترخيص {lic_id} إلى جهاز جديد")
            dlg.geometry("430x250")
            dlg.configure(bg=CARD_LIGHT)
            dlg.transient(self)
            dlg.grab_set()

            tk.Label(dlg, text="أدخل بصمة الجهاز الجديد", font=UI_FONT_BOLD, fg=TEXT_DARK, bg=CARD_LIGHT, anchor="e").pack(fill="x", padx=20, pady=(18, 4))
            new_fp_var = tk.StringVar()
            tk.Entry(dlg, textvariable=new_fp_var, font=MONO_FONT, relief="flat", highlightbackground=BORDER_LIGHT, highlightthickness=1).pack(fill="x", padx=20, ipady=7)

            tk.Label(dlg, text="سبب النقل (اختياري)", font=UI_FONT_BOLD, fg=TEXT_DARK, bg=CARD_LIGHT, anchor="e").pack(fill="x", padx=20, pady=(12, 4))
            reason_var = tk.StringVar()
            tk.Entry(dlg, textvariable=reason_var, font=UI_FONT, justify="right", relief="flat", highlightbackground=BORDER_LIGHT, highlightthickness=1).pack(fill="x", padx=20, ipady=7)

            def _confirm() -> None:
                assert self.vault is not None
                try:
                    rec = self.vault.transfer_license(lic_id, new_fp_var.get(), reason_var.get())
                    dlg.destroy()
                    self._refresh_registry()
                    self._refresh_events()
                    _save_record_file(rec)
                    messagebox.showinfo("تم نقل الترخيص", f"تم نقل {lic_id} إلى الجهاز الجديد وتوثيق الجهاز السابق في السجل.")
                except VaultError as exc:
                    messagebox.showerror("تعذر النقل", str(exc), parent=dlg)

            tk.Button(dlg, text="تأكيد النقل وإصدار ملف جديد", command=_confirm, font=UI_FONT_BOLD, bg=ACCENT, fg="#FFFFFF", relief="flat", pady=9, cursor="hand2").pack(fill="x", padx=20, pady=(18, 10))

        def _do_status(next_status: str) -> None:
            assert self.vault is not None
            lic_id = _selected_id()
            if not lic_id:
                return
            try:
                self.vault.set_license_status(lic_id, next_status)
                self._refresh_registry()
                self._refresh_events()
            except VaultError as exc:
                messagebox.showerror("خطأ", str(exc))

        tk.Button(act_bar, text="نقل لجهاز جديد", command=_do_transfer, font=UI_FONT_BOLD, bg=ACCENT, fg="#FFFFFF", relief="flat", padx=14, pady=6, cursor="hand2").pack(side="right", padx=(8, 0))
        tk.Button(act_bar, text="إعادة إصدار .axlic", command=_do_reissue, font=UI_FONT_BOLD, bg="#E2E8F0", fg=TEXT_DARK, relief="flat", padx=14, pady=6, cursor="hand2").pack(side="right", padx=(8, 0))
        tk.Button(act_bar, text="إيقاف مؤقت", command=lambda: _do_status("Suspended"), font=UI_FONT, bg="#FEF3C7", fg=WARNING, relief="flat", padx=12, pady=6, cursor="hand2").pack(side="right", padx=(8, 0))
        tk.Button(act_bar, text="استئناف", command=lambda: _do_status("Active"), font=UI_FONT, bg="#DCFCE7", fg=SUCCESS, relief="flat", padx=12, pady=6, cursor="hand2").pack(side="right", padx=(8, 0))
        tk.Button(act_bar, text="إلغاء مرجعي", command=lambda: _do_status("Revoked"), font=UI_FONT, bg="#FEE2E2", fg=DANGER, relief="flat", padx=12, pady=6, cursor="hand2").pack(side="right")

        self.search_var.trace_add("write", lambda *_a: self._refresh_registry())
        self.filter_status_var.trace_add("write", lambda *_a: self._refresh_registry())
        self.filter_edition_var.trace_add("write", lambda *_a: self._refresh_registry())
        self._refresh_registry()

    def _refresh_registry(self) -> None:
        if self.vault is None or not hasattr(self, "tree"):
            return
        for item in self.tree.get_children():
            self.tree.delete(item)
        rows = self.vault.filter_licenses(
            query=self.search_var.get(),
            status=self.filter_status_var.get(),
            edition=self.filter_edition_var.get(),
        )
        for row in rows:
            self.tree.insert(
                "",
                "end",
                values=(
                    str(row.get("issuedAt", ""))[:10],
                    STATUS_LABELS_AR.get(str(row.get("status", "")), str(row.get("status", ""))),
                    row.get("maximumSupportedVersion", ""),
                    row.get("deviceFingerprint", ""),
                    row.get("edition", ""),
                    row.get("customerName", ""),
                    row.get("licenseId", ""),
                ),
            )
        all_rows = self.vault.licenses
        active = sum(1 for r in all_rows if r.get("status") == "Active")
        self.registry_summary_lbl.config(
            text=f"المعروض: {len(rows)} · الإجمالي: {len(all_rows)} · النشط: {active}"
        )

    # --- Tab 3: Public Key & Signature Verifier ---
    def _build_verify_tab(self, parent: tk.Frame) -> None:
        assert self.vault is not None
        parent.columnconfigure(0, weight=1)
        parent.columnconfigure(1, weight=1)

        pub_card = tk.Frame(parent, bg=CARD_LIGHT, highlightbackground=BORDER_LIGHT, highlightthickness=1, padx=20, pady=18)
        pub_card.grid(row=0, column=1, sticky="nsew", padx=(10, 0))

        tk.Label(pub_card, text="المفتاح العام SPKI (يُوضع داخل AXION ERP فقط)", font=TITLE_FONT, fg=TEXT_DARK, bg=CARD_LIGHT, anchor="e").pack(fill="x")
        tk.Label(pub_card, text=f"بصمة SHA-256: {self.vault.public_fingerprint}", font=("Consolas", 8), fg=MUTED_DARK, bg=CARD_LIGHT, anchor="e", wraplength=440).pack(fill="x", pady=(6, 8))

        pub_text = tk.Text(pub_card, height=9, font=("Consolas", 9), bg="#F8FAFC", fg=TEXT_DARK, relief="flat", highlightbackground=BORDER_LIGHT, highlightthickness=1, padx=10, pady=8)
        pub_text.pack(fill="x")
        pub_text.insert("1.0", self.vault.public_key_pem)
        pub_text.config(state="disabled")

        pub_btns = tk.Frame(pub_card, bg=CARD_LIGHT)
        pub_btns.pack(fill="x", pady=(10, 0))

        def _copy_pub() -> None:
            assert self.vault is not None
            self.clipboard_clear()
            self.clipboard_append(self.vault.public_key_pem)
            messagebox.showinfo("تم النسخ", "تم نسخ المفتاح العام SPKI بنجاح. يمكنك لصقه في إعدادات الترخيص داخل AXION ERP.")

        def _export_pub() -> None:
            assert self.vault is not None
            path = filedialog.asksaveasfilename(title="تصدير ملف المفتاح العام PEM", initialfile=DEFAULT_PUBLIC_KEY_FILENAME, defaultextension=".pem", filetypes=[("PEM", "*.pem")])
            if path:
                self.vault.export_public_key_file(Path(path))
                messagebox.showinfo("تم التصدير", f"تم حفظ المفتاح العام في:\n{path}")

        tk.Button(pub_btns, text="تصدير ملف .pem", command=_export_pub, font=UI_FONT_BOLD, bg=ACCENT, fg="#FFFFFF", relief="flat", padx=14, pady=6, cursor="hand2").pack(side="right", padx=(8, 0))
        tk.Button(pub_btns, text="نسخ المفتاح العام", command=_copy_pub, font=UI_FONT_BOLD, bg="#E2E8F0", fg=TEXT_DARK, relief="flat", padx=14, pady=6, cursor="hand2").pack(side="right")

        ver_card = tk.Frame(parent, bg=CARD_LIGHT, highlightbackground=BORDER_LIGHT, highlightthickness=1, padx=20, pady=18)
        ver_card.grid(row=0, column=0, sticky="nsew", padx=(0, 10))

        tk.Label(ver_card, text="فحص ملف أو رمز ترخيص (.axlic / AX1)", font=TITLE_FONT, fg=TEXT_DARK, bg=CARD_LIGHT, anchor="e").pack(fill="x")
        ver_input = tk.Text(ver_card, height=7, font=("Consolas", 9), bg="#FFFFFF", fg=TEXT_DARK, relief="flat", highlightbackground=BORDER_LIGHT, highlightthickness=1, padx=8, pady=8)
        ver_input.pack(fill="x", pady=(10, 8))

        tk.Label(ver_card, text="بصمة جهاز للتحقق (اختياري)", font=UI_FONT_BOLD, fg=MUTED_DARK, bg=CARD_LIGHT, anchor="e").pack(fill="x")
        ver_fp_var = tk.StringVar()
        tk.Entry(ver_card, textvariable=ver_fp_var, font=MONO_FONT, relief="flat", highlightbackground=BORDER_LIGHT, highlightthickness=1).pack(fill="x", ipady=6, pady=(3, 10))

        ver_result = tk.Label(ver_card, text="", font=UI_FONT_BOLD, bg=CARD_LIGHT, anchor="e", wraplength=430, justify="right")
        ver_result.pack(fill="x", pady=(8, 0))

        def _load_axlic() -> None:
            path = filedialog.askopenfilename(title="اختر ملف ترخيص", filetypes=[("AXION License", "*.axlic *.json *.txt"), ("All Files", "*.*")])
            if path:
                ver_input.delete("1.0", "end")
                ver_input.insert("1.0", Path(path).read_text(encoding="utf-8"))

        def _check_sig() -> None:
            assert self.vault is not None
            raw = ver_input.get("1.0", "end").strip()
            if not raw:
                return
            try:
                res = verify_ax1_token(raw, self.vault.public_key_pem, ver_fp_var.get().strip() or None)
            except VaultError as exc:
                ver_result.config(text=str(exc), fg=DANGER)
                return
            if not res["valid"]:
                ver_result.config(text=f"غير صالح: {res['reason']}", fg=DANGER)
                return
            p = res["payload"]
            ver_result.config(
                text=f"صالح ومطابق للتوقيع: {p['licenseId']} · {p['customerName']} · {p['edition']} · {p['deviceFingerprint']}",
                fg=SUCCESS,
            )

        vbtns = tk.Frame(ver_card, bg=CARD_LIGHT)
        vbtns.pack(fill="x")
        tk.Button(vbtns, text="فحص التوقيع الآن", command=_check_sig, font=UI_FONT_BOLD, bg=ACCENT, fg="#FFFFFF", relief="flat", padx=14, pady=6, cursor="hand2").pack(side="right", padx=(8, 0))
        tk.Button(vbtns, text="فتح ملف .axlic...", command=_load_axlic, font=UI_FONT, bg="#E2E8F0", fg=TEXT_DARK, relief="flat", padx=12, pady=6, cursor="hand2").pack(side="right")

    # --- Tab 4: Vault Security & Audit Log ---
    def _build_security_tab(self, parent: tk.Frame) -> None:
        parent.columnconfigure(0, weight=1)
        parent.columnconfigure(1, weight=1)
        parent.rowconfigure(0, weight=1)

        log_card = tk.Frame(parent, bg=CARD_LIGHT, highlightbackground=BORDER_LIGHT, highlightthickness=1, padx=16, pady=16)
        log_card.grid(row=0, column=0, sticky="nsew", padx=(0, 10))
        tk.Label(log_card, text="سجل العمليات داخل الخزنة المشفرة", font=TITLE_FONT, fg=TEXT_DARK, bg=CARD_LIGHT, anchor="e").pack(fill="x", pady=(0, 8))

        self.events_list = tk.Text(log_card, font=("Consolas", 9), bg="#F8FAFC", fg=TEXT_DARK, relief="flat", highlightbackground=BORDER_LIGHT, highlightthickness=1, padx=10, pady=10, wrap="word")
        self.events_list.pack(fill="both", expand=True)
        self._refresh_events()

        sec_card = tk.Frame(parent, bg=CARD_LIGHT, highlightbackground=BORDER_LIGHT, highlightthickness=1, padx=20, pady=18)
        sec_card.grid(row=0, column=1, sticky="nsew", padx=(10, 0))
        tk.Label(sec_card, text="إدارة كلمة مرور الخزنة والنسخ الاحتياطي", font=TITLE_FONT, fg=TEXT_DARK, bg=CARD_LIGHT, anchor="e").pack(fill="x", pady=(0, 12))

        old_pw_var = tk.StringVar()
        new_pw_var = tk.StringVar()
        conf_pw_var = tk.StringVar()

        for lbl, var in [
            ("كلمة المرور الحالية", old_pw_var),
            ("كلمة المرور الجديدة (8 أحرف على الأقل)", new_pw_var),
            ("تأكيد كلمة المرور الجديدة", conf_pw_var),
        ]:
            tk.Label(sec_card, text=lbl, font=UI_FONT_BOLD, fg=TEXT_DARK, bg=CARD_LIGHT, anchor="e").pack(fill="x")
            tk.Entry(sec_card, textvariable=var, show="•", font=UI_FONT, relief="flat", highlightbackground=BORDER_LIGHT, highlightthickness=1).pack(fill="x", ipady=7, pady=(3, 10))

        def _change_pw() -> None:
            assert self.vault is not None
            if new_pw_var.get() != conf_pw_var.get():
                messagebox.showerror("خطأ", "كلمتا المرور الجديدتان غير متطابقتين.")
                return
            try:
                self.vault.change_password(old_pw_var.get(), new_pw_var.get())
                old_pw_var.set("")
                new_pw_var.set("")
                conf_pw_var.set("")
                self._refresh_events()
                messagebox.showinfo("تم التحديث", "تم تغيير كلمة مرور المالك وإعادة تشفير الخزنة بنجاح.")
            except VaultError as exc:
                messagebox.showerror("خطأ", str(exc))

        def _backup_vault() -> None:
            assert self.vault is not None
            save_path = filedialog.asksaveasfilename(title="حفظ نسخة احتياطية مشفرة من الخزنة", initialfile="axion_owner_vault_backup.enc", defaultextension=".enc", filetypes=[("Encrypted Vault", "*.enc")])
            if save_path:
                self.vault.export_encrypted_backup(Path(save_path))
                self._refresh_events()
                messagebox.showinfo("تم النسخ الاحتياطي", "تم حفظ نسخة احتياطية مشفرة من الخزنة بنجاح.")

        tk.Button(sec_card, text="تحديث كلمة المرور وإعادة تشفير الخزنة", command=_change_pw, font=UI_FONT_BOLD, bg=ACCENT, fg="#FFFFFF", relief="flat", pady=9, cursor="hand2").pack(fill="x", pady=(4, 14))
        tk.Button(sec_card, text="حفظ نسخة احتياطية مشفرة (.enc)", command=_backup_vault, font=UI_FONT_BOLD, bg="#E2E8F0", fg=TEXT_DARK, relief="flat", pady=9, cursor="hand2").pack(fill="x")

    def _refresh_events(self) -> None:
        if self.vault is None or not hasattr(self, "events_list"):
            return
        self.events_list.config(state="normal")
        self.events_list.delete("1.0", "end")
        for evt in self.vault.events:
            line = f"[{str(evt.get('timestamp', ''))[:19]}] {evt.get('action', '')} | {evt.get('targetId', '')}\n  {evt.get('details', '')}\n\n"
            self.events_list.insert("end", line)
        self.events_list.config(state="disabled")


def main() -> int:
    app = AxionKeygenApp()
    app.mainloop()
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
