import React, { useEffect, useState } from "react";
import {
  FileCheck,
  Lock,
  Key,
  ExternalLink,
  ShieldAlert,
  Eye,
  Settings,
  HelpCircle,
  Minimize2,
  Layers,
  Mail,
  ChevronRight,
  ArrowLeftRight,
} from "lucide-react";
import { db } from "../../core/storage/db";
import { useI18n, LanguageToggle } from "../../shared/i18n/useI18n";
import { DigitoLogo } from "../../shared/components/DigitoLogo";
import { MattoworksBadge } from "../../shared/components/MattoworksBadge";
import type { TranslationKey } from "../../shared/i18n/translations";

const ellipsis: React.CSSProperties = {
  overflow: "hidden",
  textOverflow: "ellipsis",
  whiteSpace: "nowrap",
  minWidth: 0,
};

export const PopupApp: React.FC = () => {
  const { locale, setLocale, t } = useI18n();
  const [identityCount, setIdentityCount] = useState<number>(0);
  const [firstFingerprint, setFirstFingerprint] = useState<string | null>(null);

  useEffect(() => {
    db.identities
      .toArray()
      .then((ids) => {
        setIdentityCount(ids.length);
        if (ids.length > 0) setFirstFingerprint(ids[0].publicKeyFingerprint);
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

  const tiles: { tab: string; icon: React.ReactNode; title: TranslationKey; sub: TranslationKey }[] = [
    { tab: "protect", icon: <ShieldAlert size={16} />, title: "popup.protectTitle", sub: "popup.protectSub" },
    { tab: "sign", icon: <FileCheck size={16} />, title: "popup.signTitle", sub: "popup.signSub" },
    { tab: "verify", icon: <Eye size={16} />, title: "popup.verifyTitle", sub: "popup.verifySub" },
    { tab: "encrypt", icon: <Lock size={16} />, title: "popup.encryptTitle", sub: "popup.encryptSub" },
    { tab: "compress", icon: <Minimize2 size={16} />, title: "popup.compressTitle", sub: "popup.compressSub" },
    { tab: "merge", icon: <Layers size={16} />, title: "popup.mergeTitle", sub: "popup.mergeSub" },
  ];

  return (
    <div style={{ width: 360, boxSizing: "border-box", padding: "12px 14px", background: "transparent" }}>
      {/* Header */}
      <div style={{ display: "flex", alignItems: "center", gap: 9, marginBottom: 10 }}>
        <DigitoLogo size={32} />
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontWeight: 700, fontSize: "0.9375rem", lineHeight: 1.15, color: "var(--color-primary)" }}>
            Digito
          </div>
          <div style={{ ...ellipsis, fontSize: "0.6875rem", color: "var(--color-text-subtle)", fontWeight: 500 }}>
            {t("app.popupSubtitle")}
          </div>
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 3, flexShrink: 0 }}>
          <LanguageToggle locale={locale} setLocale={setLocale} />
          <button type="button" className="btn-icon" onClick={() => openStudio("howto")} title={t("howto.btnTooltip")}>
            <HelpCircle size={15} />
          </button>
          <button type="button" className="btn-icon" onClick={openOptions} title={t("popup.settingsTooltip")}>
            <Settings size={15} />
          </button>
        </div>
      </div>

      {/* Primary Action */}
      <button
        onClick={() => openStudio("protect")}
        className="btn btn-accent"
        style={{ width: "100%", height: 38, borderRadius: 12, marginBottom: 8 }}
      >
        <ExternalLink size={14} />
        <span style={ellipsis}>{t("popup.openStudio")}</span>
      </button>

      {/* Tiles */}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gap: 7, marginBottom: 8 }}>
        {tiles.map((tile) => (
          <button
            key={tile.tab}
            type="button"
            onClick={() => openStudio(tile.tab)}
            className="btn btn-secondary"
            style={{
              height: "auto",
              minHeight: 52,
              borderRadius: 12,
              padding: "7px 9px",
              justifyContent: "flex-start",
              alignItems: "center",
              gap: 8,
              textAlign: "left",
              minWidth: 0,
            }}
          >
            <span
              style={{
                width: 28,
                height: 28,
                borderRadius: 8,
                flexShrink: 0,
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                color: "var(--color-accent)",
                background: "rgba(0, 113, 227, 0.1)",
              }}
            >
              {tile.icon}
            </span>
            <span style={{ display: "flex", flexDirection: "column", minWidth: 0, flex: 1 }}>
              <span style={{ ...ellipsis, fontSize: "0.75rem", fontWeight: 600, color: "var(--color-text-main)", lineHeight: 1.25 }}>
                {t(tile.title)}
              </span>
              <span style={{ ...ellipsis, fontSize: "0.625rem", fontWeight: 500, color: "var(--color-text-subtle)", lineHeight: 1.3 }}>
                {t(tile.sub)}
              </span>
            </span>
          </button>
        ))}
      </div>

      {/* Upcoming Release: Converter */}
      <button
        type="button"
        onClick={() => openStudio("converter")}
        className="btn-secondary"
        style={{
          width: "100%",
          display: "flex",
          alignItems: "center",
          gap: 9,
          padding: "7px 9px",
          marginBottom: 8,
          borderRadius: 12,
          border: "1px dashed rgba(0, 113, 227, 0.45)",
          background: "linear-gradient(135deg, rgba(238, 246, 255, 0.85) 0%, rgba(245, 248, 255, 0.75) 100%)",
          cursor: "pointer",
          textAlign: "left",
          fontFamily: "inherit",
          minWidth: 0,
          boxShadow: "none",
        }}
      >
        <span
          style={{
            width: 28,
            height: 28,
            borderRadius: 8,
            flexShrink: 0,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            color: "var(--color-accent)",
            background: "rgba(0, 113, 227, 0.12)",
          }}
        >
          <ArrowLeftRight size={14} />
        </span>
        <span style={{ display: "flex", flexDirection: "column", minWidth: 0, flex: 1 }}>
          <span style={{ display: "flex", alignItems: "center", gap: 5 }}>
            <span style={{ ...ellipsis, fontSize: "0.75rem", fontWeight: 700, color: "var(--color-primary)" }}>
              {t("converter.popupBannerTitle")}
            </span>
            <span
              style={{
                fontSize: "0.5625rem",
                fontWeight: 700,
                textTransform: "uppercase",
                letterSpacing: "0.03em",
                padding: "1px 5px",
                borderRadius: 999,
                background: "rgba(0, 113, 227, 0.15)",
                color: "var(--color-accent)",
                flexShrink: 0,
              }}
            >
              {t("converter.soonBadge")}
            </span>
          </span>
          <span style={{ ...ellipsis, fontSize: "0.625rem", color: "var(--color-text-muted)" }}>
            {t("converter.popupBannerSub")}
          </span>
        </span>
        <ChevronRight size={13} style={{ color: "var(--color-accent)", flexShrink: 0 }} />
      </button>

      {/* Profile Row */}
      <button
        type="button"
        onClick={() => openStudio("identities")}
        style={{
          width: "100%",
          display: "flex",
          alignItems: "center",
          gap: 8,
          padding: "7px 9px",
          borderRadius: 12,
          border: "1px solid var(--color-border)",
          background: "rgba(255, 255, 255, 0.5)",
          cursor: "pointer",
          fontSize: "0.6875rem",
          color: "var(--color-text-muted)",
          textAlign: "left",
          fontFamily: "inherit",
        }}
      >
        <Key size={13} style={{ flexShrink: 0 }} />
        <span style={{ ...ellipsis, flex: 1 }}>
          {identityCount > 0 ? (
            <>
              {t("header.keyPrefix")} <strong style={{ fontFamily: "monospace" }}>{firstFingerprint?.slice(0, 11)}…</strong>
            </>
          ) : (
            t("popup.noKey")
          )}
        </span>
        <span style={{ color: "var(--color-accent)", fontWeight: 600, whiteSpace: "nowrap", display: "flex", alignItems: "center" }}>
          {t("popup.manageKeys")}
          <ChevronRight size={13} />
        </span>
      </button>

      {/* Footer */}
      <div
        style={{
          marginTop: 9,
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 8,
        }}
      >
        <MattoworksBadge logoHeight={11} fontSize="0.625rem" hideFeedbackLink />
        <button
          type="button"
          onClick={() => openStudio("feedback")}
          title="contact@mattoworks.com"
          style={{
            background: "none",
            border: "none",
            padding: 0,
            cursor: "pointer",
            fontFamily: "inherit",
            fontSize: "0.625rem",
            fontWeight: 600,
            color: "var(--color-accent)",
            display: "inline-flex",
            alignItems: "center",
            gap: 4,
            whiteSpace: "nowrap",
          }}
        >
          <Mail size={11} />
          {t("feedback.btnLabel")}
        </button>
      </div>
    </div>
  );
};
