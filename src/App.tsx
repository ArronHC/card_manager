import { App as CapApp } from '@capacitor/app'
import { Capacitor } from '@capacitor/core'
import { AnimatePresence, motion, useReducedMotion } from 'motion/react'
import { useEffect, useState } from 'react'
import { BackupSheet, type BackupMode } from './components/BackupSheet'
import { CardDetail, type CardOriginRect } from './components/CardDetail'
import { CardForm } from './components/CardForm'
import { CardListView } from './components/CardListView'
import { CardScanSheet } from './components/CardScanSheet'
import { ChangePinSheet } from './components/ChangePinSheet'
import { LockScreen } from './components/LockScreen'
import { ReorderSheet } from './components/ReorderSheet'
import { SettingsSheet } from './components/SettingsSheet'
import { AddButton, TopBar } from './components/TopBar'
import { ToastHost, useToast } from './components/ui/Toast'
import { WalletStack } from './components/WalletStack'
import { usePreferences, type AppPreferences } from './data/preferences'
import type { Card, CardDraft } from './data/types'
import { useCards } from './hooks/useCards'
import { useVault } from './hooks/useVault'
import { applyScreenSecurity } from './native/bridge'
import type { CardScanPatch, ScanSide } from './scan/types'
import { notifySuccess } from './ui/haptics'
import { EASE_APPLE, REDUCED, TRANSITION_DEPTH } from './ui/motion'

function UnlockedVault({
  dek,
  session,
  prefs,
  biometricAvailable,
  biometricReady,
  onUpdatePref,
  onVerifyPin,
  onChangePin,
  onEnableBiometric,
  onDisableBiometric,
  onRunExternal,
  onLock,
}: {
  dek: CryptoKey
  session: number
  prefs: AppPreferences
  biometricAvailable: boolean
  biometricReady: boolean
  onUpdatePref: (patch: Partial<AppPreferences>) => void
  onVerifyPin: (pin: string) => Promise<boolean>
  onChangePin: (oldPin: string, newPin: string) => Promise<void>
  onEnableBiometric: (pin: string) => Promise<void>
  onDisableBiometric: () => Promise<void>
  onRunExternal: <T>(fn: () => Promise<T>) => Promise<T>
  onLock: () => void
}) {
  const reduced = useReducedMotion()
  const cards = useCards(dek, session)
  const toast = useToast()
  const [detailId, setDetailId] = useState<string | null>(null)
  const [detailOrigin, setDetailOrigin] = useState<CardOriginRect | null>(null)
  const [formOpen, setFormOpen] = useState(false)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [scanOpen, setScanOpen] = useState(false)
  const [scanSide, setScanSide] = useState<ScanSide>('front')
  const [scanPatch, setScanPatch] = useState<{ token: number; patch: CardScanPatch } | null>(null)
  const [reorderOpen, setReorderOpen] = useState(false)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [pinSheetMode, setPinSheetMode] = useState<'change' | 'verify-biometric' | null>(null)
  const [backupMode, setBackupMode] = useState<BackupMode | null>(null)

  const detail = cards.cards.find((card) => card.id === detailId) ?? null
  const editing = cards.cards.find((card) => card.id === editingId) ?? null
  const filtering =
    cards.query.trim() !== '' || cards.activeTags.length > 0 || cards.activeType !== null

  const anySheetOpen =
    formOpen ||
    scanOpen ||
    reorderOpen ||
    settingsOpen ||
    pinSheetMode !== null ||
    backupMode !== null

  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return
    const sub = CapApp.addListener('backButton', () => {
      if (scanOpen) {
        setScanOpen(false)
      } else if (pinSheetMode) {
        setPinSheetMode(null)
      } else if (backupMode) {
        setBackupMode(null)
      } else if (settingsOpen) {
        setSettingsOpen(false)
      } else if (reorderOpen) {
        setReorderOpen(false)
      } else if (formOpen) {
        setFormOpen(false)
        setEditingId(null)
      } else if (detailId) {
        setDetailId(null)
      } else {
        void CapApp.minimizeApp()
      }
    })
    return () => {
      void sub.then((s) => s.remove())
    }
  }, [scanOpen, pinSheetMode, backupMode, settingsOpen, reorderOpen, formOpen, detailId])

  const openDetail = (card: Card, origin?: CardOriginRect) => {
    setDetailOrigin(origin ?? null)
    setDetailId(card.id)
  }

  const submitCard = async (draft: CardDraft) => {
    if (editingId) {
      await cards.update(editingId, draft)
      toast('已保存')
    } else {
      await cards.create(draft)
      toast('已添加')
    }
    notifySuccess()
    setEditingId(null)
  }

  const deleteCard = async (card: Card) => {
    await cards.remove(card.id)
    setDetailId(null)
    toast('已删除')
  }

  const pinTopCard = async (card: Card) => {
    await cards.pinTop(card.id)
    notifySuccess()
    toast(`已将「${card.nickname}」置顶`)
  }

  const handleTogglePref = <K extends keyof AppPreferences>(
    key: K,
    value: AppPreferences[K],
  ) => {
    onUpdatePref({ [key]: value })
  }

  const handleToggleBiometric = (next: boolean) => {
    if (next) {
      setPinSheetMode('verify-biometric')
    } else {
      void onDisableBiometric().then(() => toast('已关闭指纹/面容解锁'))
    }
  }

  const detailIndex = detail ? cards.cards.findIndex((c) => c.id === detail.id) : -1

  return (
    <>
      {/* 底部 Sheet 弹起时，底层卡包主视图平滑景深后退微缩（Apple 原生空间层次） */}
      <motion.div
        className="vault-stage"
        animate={
          anySheetOpen && !reduced
            ? {
                scale: 0.94,
                opacity: 0.56,
                borderRadius: 20,
              }
            : {
                scale: 1,
                opacity: 1,
                borderRadius: 0,
              }
        }
        transition={reduced ? REDUCED : TRANSITION_DEPTH}
      >
        <TopBar
          total={cards.cards.length}
          shown={cards.visible.length}
          query={cards.query}
          onQuery={cards.setQuery}
          availableTypes={cards.availableTypes}
          activeType={cards.activeType}
          onToggleType={cards.toggleType}
          tags={cards.allTags}
          activeTags={cards.activeTags}
          onToggleTag={cards.toggleTag}
          viewMode={prefs.viewMode}
          onToggleViewMode={() =>
            onUpdatePref({ viewMode: prefs.viewMode === 'stack' ? 'list' : 'stack' })
          }
          onOpenReorder={() => setReorderOpen(true)}
          onOpenSettings={() => setSettingsOpen(true)}
          onLock={onLock}
        />

        {cards.loading ? (
          <div style={{ flex: 1 }} />
        ) : (
          <AnimatePresence mode="wait" initial={false}>
            {prefs.viewMode === 'list' ? (
              <motion.div
                key="view-list"
                className="vault-stage__view"
                initial={reduced ? { opacity: 0 } : { opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={reduced ? { opacity: 0 } : { opacity: 0, y: -8 }}
                transition={reduced ? REDUCED : { duration: 0.22, ease: EASE_APPLE }}
              >
                <CardListView
                  cards={cards.visible}
                  filtering={filtering}
                  onSelect={openDetail}
                  onClearFilters={cards.clearFilters}
                  onOpenImport={() => setBackupMode('import')}
                />
              </motion.div>
            ) : (
              <motion.div
                key="view-stack"
                className="vault-stage__view"
                initial={reduced ? { opacity: 0 } : { opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={reduced ? { opacity: 0 } : { opacity: 0, y: -8 }}
                transition={reduced ? REDUCED : { duration: 0.22, ease: EASE_APPLE }}
              >
                <WalletStack
                  cards={cards.visible}
                  filtering={filtering}
                  onSelect={openDetail}
                  onClearFilters={cards.clearFilters}
                  onOpenImport={() => setBackupMode('import')}
                />
              </motion.div>
            )}
          </AnimatePresence>
        )}

        <AddButton
          onManual={() => {
            setEditingId(null)
            setScanPatch(null)
            setFormOpen(true)
          }}
          onScan={() => {
            setEditingId(null)
            setScanSide('front')
            setScanOpen(true)
          }}
        />
      </motion.div>

      <CardDetail
        card={detail}
        originRect={detailOrigin}
        isTop={detailIndex === 0}
        revealByDefault={prefs.revealByDefault}
        onClose={() => setDetailId(null)}
        onEdit={(card) => {
          setEditingId(card.id)
          setScanPatch(null)
          setFormOpen(true)
        }}
        onDelete={deleteCard}
        onPinTop={cards.cards.length >= 2 ? pinTopCard : undefined}
      />

      <CardForm
        open={formOpen}
        editing={editing}
        knownTags={cards.allTags}
        onlineBinLookup={prefs.onlineBinLookup}
        scanPatch={scanPatch}
        onRequestScan={(side) => {
          setScanSide(side)
          setScanOpen(true)
        }}
        onClose={() => {
          setFormOpen(false)
          setEditingId(null)
          setScanPatch(null)
        }}
        onSubmit={submitCard}
      />

      <CardScanSheet
        open={scanOpen}
        initialSide={scanSide}
        screenSecurity={prefs.screenSecurity}
        onRunExternal={onRunExternal}
        onClose={() => setScanOpen(false)}
        onApply={(patch) => {
          setScanPatch({ token: Date.now(), patch })
          setFormOpen(true)
          toast('已填入识别结果，请核对后保存')
        }}
      />

      <ReorderSheet
        open={reorderOpen}
        cards={cards.cards}
        onSaveOrder={async (ordered) => {
          await cards.reorder(ordered)
          notifySuccess()
          toast('顺序已更新')
        }}
        onClose={() => setReorderOpen(false)}
      />

      <SettingsSheet
        open={settingsOpen}
        prefs={prefs}
        biometricAvailable={biometricAvailable}
        biometricReady={biometricReady}
        cardCount={cards.cards.length}
        onClose={() => setSettingsOpen(false)}
        onTogglePref={handleTogglePref}
        onToggleBiometric={handleToggleBiometric}
        onOpenChangePin={() => setPinSheetMode('change')}
        onOpenExport={() => setBackupMode('export')}
        onOpenImport={() => setBackupMode('import')}
      />

      <ChangePinSheet
        open={pinSheetMode !== null}
        mode={pinSheetMode ?? 'change'}
        onClose={() => setPinSheetMode(null)}
        onVerifyPin={onVerifyPin}
        onChangePin={async (oldPin, newPin) => {
          await onChangePin(oldPin, newPin)
          toast('解锁 PIN 已修改')
        }}
        onVerifiedForBiometric={async (pin) => {
          await onEnableBiometric(pin)
          toast('已开启指纹/面容秒进')
        }}
      />

      <BackupSheet
        open={backupMode !== null}
        mode={backupMode ?? 'export'}
        cards={cards.cards}
        onRunExternal={onRunExternal}
        onImportCards={cards.importAll}
        onClose={() => setBackupMode(null)}
      />
    </>
  )
}

function Vault() {
  const reduced = useReducedMotion()
  const vault = useVault()
  const { prefs, update: updatePref } = usePreferences()

  useEffect(() => {
    void applyScreenSecurity(prefs.screenSecurity)
  }, [prefs.screenSecurity])

  const dek = vault.status === 'unlocked' ? vault.getDek() : null

  return (
    <div className="app">
      <AnimatePresence mode="wait">
        {vault.status === 'loading' || vault.status === 'suspended' ? (
          <motion.div key="vault-blank" className="vault-shell" />
        ) : vault.status !== 'unlocked' || !dek ? (
          <motion.div
            key={`lock-${vault.status}`}
            className="vault-shell"
            initial={reduced ? { opacity: 0 } : { opacity: 0, scale: 0.98 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={reduced ? { opacity: 0 } : { opacity: 0, scale: 0.96, y: -12 }}
            transition={reduced ? REDUCED : { duration: 0.26, ease: EASE_APPLE }}
          >
            <LockScreen
              mode={vault.status === 'setup' ? 'setup' : 'locked'}
              busy={vault.busy}
              biometricReady={vault.biometricReady}
              onSetup={vault.setupPin}
              onUnlock={vault.unlock}
              onUnlockBiometric={vault.unlockWithBiometric}
              onReset={vault.resetAll}
            />
          </motion.div>
        ) : (
          <motion.div
            key={`unlocked-${vault.session}`}
            className="vault-shell"
            initial={reduced ? { opacity: 0 } : { opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={reduced ? { opacity: 0 } : { opacity: 0, scale: 0.97 }}
            transition={reduced ? REDUCED : { duration: 0.3, ease: EASE_APPLE }}
          >
            <UnlockedVault
              dek={dek}
              session={vault.session}
              prefs={prefs}
              biometricAvailable={vault.biometricAvailable}
              biometricReady={vault.biometricReady}
              onUpdatePref={updatePref}
              onVerifyPin={vault.verifyPin}
              onChangePin={vault.changePin}
              onEnableBiometric={vault.enableBiometric}
              onDisableBiometric={vault.disableBiometric}
              onRunExternal={vault.runWithExternalActivity}
              onLock={vault.lock}
            />
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}

export default function App() {
  return (
    <ToastHost>
      <Vault />
    </ToastHost>
  )
}
