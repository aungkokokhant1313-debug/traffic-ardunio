/**
 * Realistic smartphone-camera image variations applied post-render onto
 * the 1280x960 capture canvas without shifting 3D->2D bounding box geometry:
 * - Camera optical blur (defocus / slight motion softness)
 * - Monitor/lens glare & diagonal screen sheen
 * - Reduced resolution resampling (smartphone video stream compression softness)
 * - Auto-exposure brightness/contrast/saturation & subtle CMOS noise
 *
 * (Perspective distortion is applied in 3D via camera FOV, tilt, roll, and pan
 * BEFORE bounding-box projection so annotations remain geometrically exact.)
 */

export class ImageAugmenter {
  constructor(width = 1280, height = 960) {
    this.width = width;
    this.height = height;

    this.workCanvas = document.createElement('canvas');
    this.workCanvas.width = width;
    this.workCanvas.height = height;
    this.workCtx = this.workCanvas.getContext('2d');

    this.lowResCanvas = document.createElement('canvas');
    this.lowResCtx = this.lowResCanvas.getContext('2d');
  }

  /**
   * Applies realistic randomized camera effects onto `targetCtx` (already containing
   * the clean 1280x960 3D render) and returns a list of applied augmentation tags.
   */
  applyRandomCameraEffects(targetCanvas, targetCtx) {
    const applied = [];

    // Keep ~28% of frames completely clean so YOLO learns razor-sharp baselines too
    if (Math.random() < 0.28) {
      return ['clean'];
    }

    const w = this.width;
    const h = this.height;

    // 1. Reduced resolution simulation (~28% chance): downscale then upscale
    if (Math.random() < 0.34) {
      const factor = 0.55 + Math.random() * 0.27; // 55% to 82%
      const sw = Math.max(320, Math.round(w * factor));
      const sh = Math.max(240, Math.round(h * factor));
      this.lowResCanvas.width = sw;
      this.lowResCanvas.height = sh;
      this.lowResCtx.imageSmoothingEnabled = true;
      this.lowResCtx.imageSmoothingQuality = 'medium';
      this.lowResCtx.drawImage(targetCanvas, 0, 0, sw, sh);

      targetCtx.save();
      targetCtx.imageSmoothingEnabled = true;
      targetCtx.imageSmoothingQuality = 'medium';
      targetCtx.drawImage(this.lowResCanvas, 0, 0, w, h);
      targetCtx.restore();
      applied.push(`lowres_${Math.round(factor * 100)}`);
    }

    // 2. Optical camera blur + auto-exposure color/contrast shift
    const doBlur = Math.random() < 0.38;
    const doColorShift = Math.random() < 0.55;
    if (doBlur || doColorShift) {
      const filters = [];
      if (doBlur) {
        const px = (0.5 + Math.random() * 1.25).toFixed(2);
        filters.push(`blur(${px}px)`);
        applied.push('blur');
      }
      if (doColorShift) {
        const bright = (0.88 + Math.random() * 0.26).toFixed(2);
        const contrast = (0.9 + Math.random() * 0.24).toFixed(2);
        const sat = (0.85 + Math.random() * 0.32).toFixed(2);
        filters.push(`brightness(${bright}) contrast(${contrast}) saturate(${sat})`);
        applied.push('exposure');
      }

      this.workCtx.clearRect(0, 0, w, h);
      this.workCtx.drawImage(targetCanvas, 0, 0);

      targetCtx.save();
      targetCtx.filter = filters.join(' ');
      targetCtx.drawImage(this.workCanvas, 0, 0);
      targetCtx.filter = 'none';
      targetCtx.restore();
    }

    // 3. Camera / monitor glare & reflection bloom (~38% chance)
    if (Math.random() < 0.38) {
      this.applyGlare(targetCtx, w, h);
      applied.push('glare');
    }

    // 4. Subtle vignette / lens falloff (~25% chance)
    if (Math.random() < 0.25) {
      const grad = targetCtx.createRadialGradient(w * 0.5, h * 0.5, h * 0.35, w * 0.5, h * 0.5, w * 0.72);
      grad.addColorStop(0, 'rgba(0,0,0,0)');
      grad.addColorStop(1, `rgba(0,0,0,${(0.12 + Math.random() * 0.14).toFixed(2)})`);
      targetCtx.save();
      targetCtx.fillStyle = grad;
      targetCtx.fillRect(0, 0, w, h);
      targetCtx.restore();
      applied.push('vignette');
    }

    return applied.length > 0 ? applied : ['clean'];
  }

  applyGlare(ctx, w, h) {
    ctx.save();
    ctx.globalCompositeOperation = 'screen';

    // Soft radial sun/room-light glare spot
    const gx = w * (0.12 + Math.random() * 0.76);
    const gy = h * (0.12 + Math.random() * 0.76);
    const radius = h * (0.22 + Math.random() * 0.32);
    const intensity = 0.12 + Math.random() * 0.18;

    const radGrad = ctx.createRadialGradient(gx, gy, 0, gx, gy, radius);
    radGrad.addColorStop(0, `rgba(255, 252, 240, ${intensity.toFixed(3)})`);
    radGrad.addColorStop(0.45, `rgba(255, 248, 225, ${(intensity * 0.42).toFixed(3)})`);
    radGrad.addColorStop(1, 'rgba(255, 255, 255, 0)');

    ctx.fillStyle = radGrad;
    ctx.fillRect(0, 0, w, h);

    // Optional faint diagonal monitor reflection band
    if (Math.random() < 0.55) {
      const x0 = Math.random() * w * 0.5;
      const diagGrad = ctx.createLinearGradient(x0, 0, x0 + w * 0.55, h);
      diagGrad.addColorStop(0, 'rgba(255,255,255,0)');
      diagGrad.addColorStop(0.48, `rgba(235,245,255,${(0.05 + Math.random() * 0.08).toFixed(3)})`);
      diagGrad.addColorStop(0.55, 'rgba(255,255,255,0)');
      ctx.fillStyle = diagGrad;
      ctx.fillRect(0, 0, w, h);
    }

    ctx.restore();
  }
}
