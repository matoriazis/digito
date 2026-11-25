import React, { useEffect, useState } from "react";
import { Shield, FileCheck, Lock, Key, ExternalLink, ShieldAlert, Eye, Settings, HelpCircle } from "lucide-react";
import { db } from "../../core/storage/db";
import { useI18n, LanguageToggle } from "../../shared/i18n/useI18n";

export const PopupApp: React.FC = () => {
  const { locale, setLocale, t } = useI18n();
  const [identityCount, setIdentityCount] = useState<number>(0);
  const [firstFingerprint, setFirstFingerprint] = useState<string | null>(null);

  useEffect(() => {
    db.identities
      .toArray()
      .then((ids) => {
        setIdentityCount(ids.length);
        if (ids.length > 0) {
          setFirstFingerprint(ids[0].publicKeyFingerprint);
        }
      })
      .catch(() => setIdentityCount(0));
  }, []);

  const openStudio = (tab?: string) => {
    const url = tab ? `studio.html#${tab}` : "studio.html";
    if (typeof chrome !== "undefined" && chrome.tabs) {
      chrome.tabs.create({ url: chrome.runtime.getURL(url) });
    } else {
      window.open(url, "_blank");
    }
  };

  const openOptions = () => {
    if (typeof chrome !== "undefined" && chrome.runtime?.openOptionsPage) {
      chrome.runtime.openOptionsPage();
    } else {
      window.open("options.html", "_blank");
    }
  };

  return (
    <div style={{ width: 360, padding: "var(--space-3)", backgroundColor: "#ffffff" }}>
      {/* Header */}
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 12 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <div
            style={{
              width: 32,
              height: 32,
              borderRadius: "var(--radius-sm)",
              backgroundColor: "var(--color-primary)",
              color: "#ffffff",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <Shield size={18} />
          </div>
          <div>
            <div style={{ fontWeight: 700, fontSize: "0.9375rem", lineHeight: 1.2, color: "var(--color-primary)" }}>
              SecureDocs
            </div>
            <div style={{ fontSize: "0.6875rem", color: "var(--color-text-subtle)", fontWeight: 500 }}>
              {t("app.popupSubtitle")}
            </div>
          </div>
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
          <LanguageToggle locale={locale} setLocale={setLocale} />
          <button
            type="button"
            className="btn-icon"
            onClick={() => openStudio("howto")}
            title={t("howto.btnTooltip")}
          >
            <HelpCircle size={16} />
          </button>
          <button
            type="button"
            className="btn-icon"
            onClick={openOptions}
            title={t("popup.settingsTooltip")}
          >
            <Settings size={16} />
          </button>
        </div>
      </div>

      {/* Security Status Card */}
      <div
        style={{
          backgroundColor: "var(--color-success-bg)",
          border: "1px solid var(--color-success-border)",
          borderRadius: "var(--radius-md)",
          padding: "8px 12px",
          display: "flex",
          alignItems: "center",
          gap: 10,
          marginBottom: 12,
        }}
      >
        <span style={{ width: 8, height: 8, borderRadius: "50%", backgroundColor: "#16a34a", flexShrink: 0 }} />
        <div style={{ fontSize: "0.75rem", color: "var(--color-success-text)" }}>
          <strong style={{ display: "block" }}>{t("popup.sandboxTitle")}</strong>
          {t("popup.sandboxDesc")}
        </div>
      </div>

      {/* Primary Action Button */}
      <button
        onClick={() => openStudio("protect")}
        className="btn btn-primary"
        style={{ width: "100%", height: 38, marginBottom: 8, justifyContent: "center" }}
      >
        <ExternalLink size={15} />
        {t("popup.openStudio")}
      </button>

      {/* Feature Navigation Grid */}
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8, marginBottom: 12 }}>
        <button
          onClick={() => openStudio("protect")}
          className="btn btn-secondary"
          style={{ height: 42, flexDirection: "column", gap: 2, padding: "4px 8px", fontSize: "0.6875rem" }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 4, fontWeight: 600, color: "var(--color-text-main)" }}>
            <ShieldAlert size={14} style={{ color: "var(--color-accent)" }} />
            {t("popup.protectTitle")}
          </div>
          <span style={{ color: "var(--color-text-subtle)", fontSize: "0.625rem" }}>{t("popup.protectSub")}</span>
        </button>

        <button
          onClick={() => openStudio("sign")}
          className="btn btn-secondary"
          style={{ height: 42, flexDirection: "column", gap: 2, padding: "4px 8px", fontSize: "0.6875rem" }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 4, fontWeight: 600, color: "var(--color-text-main)" }}>
            <FileCheck size={14} style={{ color: "var(--color-accent)" }} />
            {t("popup.signTitle")}
          </div>
          <span style={{ color: "var(--color-text-subtle)", fontSize: "0.625rem" }}>{t("popup.signSub")}</span>
        </button>

        <button
          onClick={() => openStudio("verify")}
          className="btn btn-secondary"
          style={{ height: 42, flexDirection: "column", gap: 2, padding: "4px 8px", fontSize: "0.6875rem" }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 4, fontWeight: 600, color: "var(--color-text-main)" }}>
            <Eye size={14} style={{ color: "var(--color-accent)" }} />
            {t("popup.verifyTitle")}
          </div>
          <span style={{ color: "var(--color-text-subtle)", fontSize: "0.625rem" }}>{t("popup.verifySub")}</span>
        </button>

        <button
          onClick={() => openStudio("encrypt")}
          className="btn btn-secondary"
          style={{ height: 42, flexDirection: "column", gap: 2, padding: "4px 8px", fontSize: "0.6875rem" }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 4, fontWeight: 600, color: "var(--color-text-main)" }}>
            <Lock size={14} style={{ color: "var(--color-accent)" }} />
            {t("popup.encryptTitle")}
          </div>
          <span style={{ color: "var(--color-text-subtle)", fontSize: "0.625rem" }}>{t("popup.encryptSub")}</span>
        </button>
      </div>

      {/* Footer / Key Status */}
      <div
        style={{
          borderTop: "1px solid var(--color-border)",
          paddingTop: 10,
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          fontSize: "0.6875rem",
          color: "var(--color-text-muted)",
        }}
      >
        <span style={{ display: "flex", alignItems: "center", gap: 4 }}>
          <Key size={12} />
          {identityCount > 0 ? (
            <span>{t("header.keyPrefix")} <strong>{firstFingerprint?.slice(0, 11)}...</strong></span>
          ) : (
            <span>{t("popup.noKey")}</span>
          )}
        </span>

        <button
          type="button"
          onClick={() => openStudio("identities")}
          style={{
            background: "none",
            border: "none",
            color: "var(--color-accent)",
            fontWeight: 600,
            cursor: "pointer",
            fontSize: "0.6875rem",
            padding: 0,
          }}
        >
          {t("popup.manageKeys")}
        </button>
      </div>
    </div>
  );
};
