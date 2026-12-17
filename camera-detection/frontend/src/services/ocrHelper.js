import { api } from '../services/api.js';
import { readVehiclePlateOffline } from '../services/ocrService.js';
import { captureSceneWithBox } from '../services/surveillanceEngine.js';

/**
 * Runs offline OCR asynchronously for a detected vehicle track without blocking the video loop.
 * Captures the scene snapshot synchronously before awaiting OCR so the clearest frame where
 * the plate was read replaces the initial far-away blurry capture.
 */
export async function ocrPlateSafely(
  sourceEl,
  vehicleBox,
  trackKey,
  tracker,
  vehicleGallery,
  cameraCode,
  setSessionFeed
) {
  tracker.markOcrAttempt(trackKey);
  const { dataUrl, bbox } = captureSceneWithBox(sourceEl, vehicleBox);
  const plate = await readVehiclePlateOffline(sourceEl, vehicleBox);
  if (!plate) return;

  const updated = tracker.attachPlateToTrack(trackKey, plate, vehicleGallery || []);
  if (!updated) return;

  setSessionFeed((prev) =>
    prev.map((item) =>
      item.trackKey === trackKey
        ? {
            ...item,
            displayName: updated.displayName,
            accessStatus: updated.accessStatus,
            capture: dataUrl || item.capture,
          }
        : item
    )
  );

  api
    .upsertEvent({
      track_key: trackKey,
      entity_category: 'vehicle',
      object_label: updated.objectLabel,
      detected_plate: plate,
      confidence_score: updated.confidenceScore,
      bbox,
      capture_base64: dataUrl,
      upgrade_capture: Boolean(dataUrl),
      source_code: cameraCode,
      access_status: updated.accessStatus,
    })
    .catch(() => {});
}
