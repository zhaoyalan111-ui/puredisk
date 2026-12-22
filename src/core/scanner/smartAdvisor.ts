import fs from 'node:fs';
import path from 'node:path';
import type { LargeFileTag, SmartVerdict } from '@shared/types';

export interface AdviceResult {
  tag: LargeFileTag;
  verdict: SmartVerdict;
  reasonZh: string;
  reasonEn: string;
  impactZh: string;
  impactEn: string;
}

const ARCHIVE_EXTS = new Set(['.zip', '.rar', '.7z', '.tar', '.gz', '.bz2', '.xz']);
const INSTALLER_EXTS = new Set(['.exe', '.msi', '.msix', '.msp', '.cab']);
const VIDEO_EXTS = new Set(['.mp4', '.mkv', '.mov', '.avi', '.wmv', '.flv', '.webm']);
const DISK_IMAGE_EXTS = new Set(['.iso', '.img', '.vhd', '.vhdx', '.vmdk', '.ova']);
const MODEL_EXTS = new Set(['.gguf', '.safetensors', '.pt', '.pth', '.ckpt', '.onnx', '.bin']);
const DOC_EXTS = new Set(['.pdf', '.psd', '.ai', '.pptx', '.docx', '.xlsx']);

const INSTALLER_NAME_HINT = /(?:setup|install|installer|update|updater|redist|vcredist|setup_|_x64|_x86)/i;

function isArchiveAlreadyExtracted(archivePath: string): boolean {
  const dir = path.dirname(archivePath);
  const ext = path.extname(archivePath);
  const stem = path.basename(archivePath, ext).replace(/\.tar$/i, '');
  if (!stem || stem.length < 3) return false;
  const siblingDir = path.join(dir, stem);
  try {
    if (fs.existsSync(siblingDir) && fs.statSync(siblingDir).isDirectory()) {
      return true;
    }
  } catch {
    // ignore
  }
  return false;
}

/**
 * Plain-language Smart Verdict Engine for non-technical users.
 * Inspects file type, age, location (e.g., Downloads), sibling extracted folder, and installer cues
 * to produce a concrete recommendation (`recommend_clean` / `review_optional` / `recommend_keep`)
 * plus a plain-human "What happens if I delete this?" impact guarantee.
 */
export function evaluateLargeFileAdvice(
  filePath: string,
  modifiedAtMs: number,
  nowMs = Date.now()
): AdviceResult {
  const ext = path.extname(filePath).toLowerCase();
  const baseName = path.basename(filePath);
  const lowerPath = filePath.toLowerCase();
  const ageDays = Math.max(0, Math.floor((nowMs - modifiedAtMs) / (1000 * 60 * 60 * 24)));
  const inDownloads = lowerPath.includes('\\downloads\\');

  // 1. Installers (.exe / .msi / .msix)
  if (INSTALLER_EXTS.has(ext)) {
    const looksLikeInstaller = ext !== '.exe' || inDownloads || INSTALLER_NAME_HINT.test(baseName);
    if (looksLikeInstaller && ageDays >= 14) {
      return {
        tag: 'installer',
        verdict: 'recommend_clean',
        reasonZh: `放置已 ${ageDays} 天的旧安装包（位于${inDownloads ? '下载目录' : '硬盘'}），通常在安装完成后即可删除`,
        reasonEn: `Old installer untouched for ${ageDays} days; typically unnecessary once installed`,
        impactZh: '删除影响：不会卸载已装好的软件，也不会影响系统运行，可随时从回收站还原',
        impactEn: 'Impact: Does NOT uninstall the app or affect Windows; recoverable from Recycle Bin',
      };
    }
    return {
      tag: 'installer',
      verdict: 'review_optional',
      reasonZh: '近期下载或存放的程序/安装包文件',
      reasonEn: 'Recent executable or installer package',
      impactZh: '删除影响：若为安装包则删后不影响已装软件；若为绿色免安装软件本体则请保留',
      impactEn: 'Impact: Safe if it is a setup installer; keep if it is a portable app executable',
    };
  }

  // 2. Archives (.zip / .rar / .7z) — smart sibling extracted-folder check!
  if (ARCHIVE_EXTS.has(ext)) {
    if (isArchiveAlreadyExtracted(filePath)) {
      return {
        tag: 'archive',
        verdict: 'recommend_clean',
        reasonZh: '智能检测到同目录下已存在同名解压文件夹，原压缩包属于冗余存档',
        reasonEn: 'Detected an already-extracted sibling folder with the same name',
        impactZh: '删除影响：已解压出来的文件夹完好无损，删掉原压缩包可安全释放大空间',
        impactEn: 'Impact: Extracted folder stays untouched; removing the archive safely frees space',
      };
    }
    return {
      tag: 'archive',
      verdict: 'review_optional',
      reasonZh: `压缩包文件（${ageDays} 天未变动），尚未检测到同名解压目录`,
      reasonEn: `Compressed archive (${ageDays}d old) without a detected extracted sibling folder`,
      impactZh: '删除影响：仅移除该压缩包本身；若里面有未解压的个人资料请先打开确认',
      impactEn: 'Impact: Removes this archive only; inspect contents first if not yet extracted',
    };
  }

  // 3. Disk Images (.iso / .vhd / .vhdx / .vmdk)
  if (DISK_IMAGE_EXTS.has(ext)) {
    if (ext === '.iso' && ageDays >= 30) {
      return {
        tag: 'disk_image',
        verdict: 'recommend_clean',
        reasonZh: `陈旧光盘/系统安装镜像（${ageDays} 天未使用），装完系统或软件后极少再用`,
        reasonEn: `Old ISO disk image untouched for ${ageDays} days`,
        impactZh: '删除影响：不会影响当前 Windows 系统，后续需要时可重新下载镜像',
        impactEn: 'Impact: Does not affect your running Windows OS; re-downloadable anytime',
      };
    }
    return {
      tag: 'disk_image',
      verdict: 'review_optional',
      reasonZh: '虚拟磁盘或系统镜像文件，可能正在被虚拟机 / WSL 挂载使用',
      reasonEn: 'Virtual disk or system image; may belong to a VM or WSL instance',
      impactZh: '删除影响：如对应虚拟机仍在使用，请勿删除；确定废弃后可安全移入回收站',
      impactEn: 'Impact: Do not delete if a VM or WSL distro actively mounts this disk image',
    };
  }

  // 4. AI Model Weights (.gguf / .safetensors / .pt / .ckpt)
  if (MODEL_EXTS.has(ext)) {
    return {
      tag: 'model_data',
      verdict: 'review_optional',
      reasonZh: `本地 AI 模型权重或数据文件（${ageDays} 天未变动），占用体积极大`,
      reasonEn: `Local AI model weights or dataset (${ageDays}d untouched)`,
      impactZh: '删除影响：不影响系统稳定；若已不再使用该本地模型可安全清理，需要时可重新拉取',
      impactEn: 'Impact: Safe for OS stability; clear if you no longer run this local model',
    };
  }

  // 5. Videos -> Proactively recommend KEEP so non-technical users never accidentally lose personal media!
  if (VIDEO_EXTS.has(ext)) {
    return {
      tag: 'video',
      verdict: 'recommend_keep',
      reasonZh: '大体积视频媒体文件，可能为个人拍摄或收藏内容',
      reasonEn: 'Large video file; may be personal footage or saved media',
      impactZh: '删除影响：属于个人媒体内容，默认不勾选；建议先点右侧打开确认后再决定',
      impactEn: 'Impact: Personal media content — excluded from auto-recommendations; preview first',
    };
  }

  // 6. Documents / Design Assets -> Proactively recommend KEEP!
  if (DOC_EXTS.has(ext)) {
    return {
      tag: 'document',
      verdict: 'recommend_keep',
      reasonZh: '文档或设计工程文件，疑似重要学习/工作成果',
      reasonEn: 'Document or creative design asset; likely important personal work',
      impactZh: '删除影响：属于创作文档，PureDisk 默认建议保留，不会自动勾选',
      impactEn: 'Impact: Work or study file — PureDisk recommends keeping it by default',
    };
  }

  return {
    tag: 'other',
    verdict: 'review_optional',
    reasonZh: `大体积文件（${ageDays} 天未变动），建议点击右侧目录图标核实用途`,
    reasonEn: `Large file (${ageDays}d old); reveal in folder to verify purpose`,
    impactZh: '删除影响：未识别为系统关键文件，但清理前请先确认归属软件或用途',
    impactEn: 'Impact: Not a core OS file, but confirm its owning app before recycling',
  };
}
