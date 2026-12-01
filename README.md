# AV X-Scaler

Upscaler vidéo IA local (ONNX Super-Résolution) et transcodeur Haute Qualité pour **Windows** et **macOS**.

Version actuelle : **1.4**

Site officiel : <https://angelivisions.com/fr/av-x-scaler>  
Autres langues : [English](https://angelivisions.com/en/av-x-scaler) · [Deutsch](https://angelivisions.com/de/av-x-scaler) · [Español](https://angelivisions.com/es/av-x-scaler)

## Fonctionnalités

- **Upscaling de précision `×1` à `×4`** et conversion de cadence (standard ou interpolation optique).
- **Amélioration IA locale (ONNX)** : réglée par défaut sur **Aucun** à l’ouverture afin de ne jamais altérer les rushs sans demande explicite. Téléchargement au clic des modèles **Rapide · SPAN**, **Équilibré · RealPLKSR**, **Haute rest. · Nomos** ou import d’un modèle `.onnx` personnalisé, avec curseurs simplifiés *Désactivé / Faible / Moyen / Fort*.
- **Codecs Haute Qualité 8-bit et 10-bit** : Apple ProRes (Proxy à 4444), Avid DNxHR, DNxHD, H.264, H.265 et AV1, dans des conteneurs `.MOV` ou `.MP4`.
- **Gestion audio complète** : conserver la piste d’origine, supprimer l’audio ou transcoder en WAV 16/24-bit, ALAC, AAC ou MP3.
- **Colonne et filtre « Couche alpha »** : détection automatique de la transparence dès l’import (`Oui` / `-`), tri et filtrage instantanés.
- **Lecteur d’aperçu intégré** : lecture automatique en boucle, navigation image par image et comparateur *Source / Exporté*.
- **Accélération matérielle GPU & repli automatique** : NVIDIA NVENC, Intel QSV, AMD AMF, Apple VideoToolbox, ainsi que DirectML / CoreML pour l’inférence ONNX avec bascule CPU transparente si nécessaire.
- **Sécurité & RGPD** : exécution 100 % locale sans télémétrie ni cloud, protection contre la fermeture accidentelle en cours de conversion, fenêtre de CGU/RGPD au premier lancement.
- **Multilingue 4 langues** : français, anglais, allemand et espagnol, modifiables sans redémarrage.

## Structure

```text
app/                  Application Electron + React + TypeScript + Vite + Tailwind CSS
LANCER_AV_XSCALER.bat Lanceur rapide sous Windows
LICENSE               Licence MIT
```

Les dossiers `app/node_modules/`, `app/dist-*` et `app/release/` ne sont pas versionnés. Les installeurs Windows (`.zip`) et le `.dmg` macOS sont distribués depuis la page officielle.

## Développement & tests

Prérequis : **Node.js 20/22 LTS**, **npm**, ainsi que `ffmpeg` et `ffprobe` disponibles sur le système.

```bash
cd app
npm install
npx tsc --noEmit
npm run build
npm test
```

Pour lancer l’application en mode développement :

```bash
cd app
npm run dev
```

## Empaquetage Windows

```powershell
cd app
npm run dist:win:zip
```

Génère dans `app/release/` :
- `AV-X-Scaler-1.4-windows-setup.exe` et `AV-X-Scaler-1.4-windows-setup.zip`
- `AV-X-Scaler-1.4-windows-portable.exe` et `AV-X-Scaler-1.4-windows-portable.zip`
- `SHA256SUMS.txt`

## Crédits & composants Open Source

AV X-Scaler s’appuie notamment sur les technologies et travaux open source suivants :

- **FFmpeg & FFprobe** — analyse média, décodage, redimensionnement et encodage vidéo/audio.
- **ONNX Runtime** (`onnxruntime-node`) — exécution locale des modèles neuronaux via DirectML, CoreML et CPU.
- **Video2X & OpenModelDB** — inspiration architecturale et modèles de super-résolution open source (SPAN, RealPLKSR, Nomos).
- **Electron**, **React**, **Vite**, **Tailwind CSS** et **Lucide Icons**.

## Soutenir le projet

<https://www.paypal.com/donate/?hosted_button_id=WZBCQXPEHHDDC>

## Licence

Distribué sous licence **MIT**. Voir [`LICENSE`](LICENSE).

---

© 2026 Angeli Visions — <https://www.angelivisions.com>
