import { Camera, Film, Image as ImageIcon } from 'lucide-react';

const MODES = [
  { id: 'photo', label: 'Photo test', icon: ImageIcon },
  { id: 'video', label: 'Vidéo locale', icon: Film },
  { id: 'webcam', label: 'Webcam', icon: Camera },
];

/**
 * Sélecteur réutilisable de source média (Photo / Vidéo locale / Webcam)
 * pour le protocole de test progressif et l'exploitation réelle.
 */
export default function MediaSourceSelector({
  mode,
  onModeChange,
  onFileSelected,
  fileName = '',
  disabled = false,
}) {
  const accept = mode === 'photo' ? 'image/*' : mode === 'video' ? 'video/*' : '';

  return (
    <div className="source-bar">
      <div className="source-tabs" role="tablist" aria-label="Source média">
        {MODES.map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            type="button"
            disabled={disabled}
            className={`source-tab ${mode === id ? 'active' : ''}`}
            onClick={() => onModeChange(id)}
          >
            <Icon size={14} />
            {label}
          </button>
        ))}
      </div>

      {mode !== 'webcam' && (
        <label className="file-picker-btn">
          <input
            type="file"
            accept={accept}
            disabled={disabled}
            onChange={(e) => {
              const file = e.target.files?.[0] || null;
              if (file) onFileSelected(file);
              e.target.value = '';
            }}
          />
          <span>
            {fileName
              ? `Fichier : ${fileName}`
              : mode === 'photo'
                ? 'Choisir une photo (.jpg / .png)...'
                : 'Choisir une vidéo (.mp4 / .webm)...'}
          </span>
        </label>
      )}
    </div>
  );
}
