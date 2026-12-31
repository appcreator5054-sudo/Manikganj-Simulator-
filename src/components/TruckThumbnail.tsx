import React, { useEffect, useState } from 'react';
import { VehicleConfig } from '../types/game';

interface TruckThumbnailProps {
  vehicle: VehicleConfig;
  className?: string;
}

/**
 * Displays the real uploaded truck preview image when `vehicle.previewImage`
 * is provided, and gracefully falls back to a deterministic SVG side-profile
 * illustration matching the truck body type, colors, axle count, and livery.
 */
export const TruckThumbnail: React.FC<TruckThumbnailProps> = ({
  vehicle,
  className = 'h-10 w-20',
}) => {
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    setImgFailed(false);
  }, [vehicle.previewImage]);

  if (vehicle.previewImage && !imgFailed) {
    return (
      <img
        src={vehicle.previewImage}
        alt={vehicle.nameEn}
        loading="lazy"
        decoding="async"
        onError={() => setImgFailed(true)}
        className={`${className} rounded bg-slate-100/95 object-contain p-0.5`}
      />
    );
  }

  const cab = vehicle.defaultCabColor || '#f5c400';
  const body = vehicle.containerColor || vehicle.defaultCargoColor || '#1d4ed8';
  const tarp = vehicle.tarpColor || body;
  const isBonnet = vehicle.cabStyle === 'bonnet_pickup' || !vehicle.isCabOver;
  const isHighRoof = vehicle.cabStyle === 'high_roof' || vehicle.cabStyle === 'prime_mover';
  const isContainer = Boolean(vehicle.isContainer || vehicle.type === 'box_body');
  const axles =
    vehicle.axleCount ??
    (vehicle.type === 'long_trailer'
      ? 4
      : vehicle.type === 'heavy_cargo' ||
        vehicle.type === 'flatbed' ||
        vehicle.type === 'dump_truck' ||
        vehicle.type === 'tanker_truck'
      ? 3
      : 2);

  // Wheel centers positioned along X in 0..120 viewBox (facing RIGHT)
  const wheelXs =
    axles >= 4
      ? [20, 35, 62, 98]
      : axles === 3
      ? [22, 39, 94]
      : isBonnet
      ? [28, 92]
      : [27, 94];

  return (
    <svg
      viewBox="0 0 120 56"
      className={className}
      aria-label={vehicle.nameEn}
      role="img"
    >
      {/* Ground contact shadow */}
      <ellipse cx="60" cy="49" rx="52" ry="3.5" fill="rgba(2,6,23,0.55)" />

      {/* Chassis rail */}
      <rect x="10" y="37" width="100" height="4.5" rx="1.5" fill="#1e293b" />

      {/* ========== CARGO BODY PER EXACT TYPE ========== */}
      {vehicle.type === 'tanker_truck' ? (
        <g>
          {/* Saddle cradles */}
          <rect x="16" y="33" width="6" height="5" fill="#0f172a" />
          <rect x="42" y="33" width="6" height="5" fill="#0f172a" />
          <rect x="66" y="33" width="6" height="5" fill="#0f172a" />
          {/* Oval fuel tanker cylinder */}
          <rect x="10" y="15" width="66" height="20" rx="10" fill={body} stroke="#334155" strokeWidth="1" />
          {/* Padma Oil red/yellow livery band */}
          <rect x="14" y="23" width="58" height="5" fill="#b91c1c" />
          <rect x="14" y="21.5" width="58" height="1.5" fill="#facc15" />
          {/* Baffle rings */}
          <line x1="27" y1="15" x2="27" y2="35" stroke="#334155" strokeWidth="1.5" />
          <line x1="43" y1="15" x2="43" y2="35" stroke="#334155" strokeWidth="1.5" />
          <line x1="59" y1="15" x2="59" y2="35" stroke="#334155" strokeWidth="1.5" />
          {/* Top catwalk & manholes */}
          <rect x="20" y="12.5" width="46" height="2.2" fill="#475569" />
          <rect x="28" y="10.5" width="6" height="2.5" rx="1" fill="#cbd5e1" />
          <rect x="40" y="10.5" width="6" height="2.5" rx="1" fill="#cbd5e1" />
          <rect x="52" y="10.5" width="6" height="2.5" rx="1" fill="#cbd5e1" />
          {/* Rear hazard diamond */}
          <rect x="11" y="22.5" width="5" height="5" transform="rotate(45 13.5 25)" fill="#ef4444" />
        </g>
      ) : vehicle.type === 'dump_truck' ? (
        <g>
          {/* Sloped-front heavy steel dump hopper */}
          <polygon
            points="12,36 16,18 71,18 74,14 80,14 80,18 74,18 74,36"
            fill={body}
            stroke="#1e293b"
            strokeWidth="1"
          />
          {/* Steel vertical ribs */}
          {[24, 35, 46, 57, 68].map((rx) => (
            <rect key={rx} x={rx} y="19" width="2.5" height="16" fill="#1e293b" opacity="0.65" />
          ))}
          {/* Upper safety stripe */}
          <rect x="15" y="20" width="58" height="2.5" fill="#f59e0b" />
          {/* Front hydraulic hoist */}
          <rect x="74" y="20" width="3" height="15" fill="#cbd5e1" />
        </g>
      ) : vehicle.type === 'long_trailer' ? (
        <g>
          {/* Extended tractor-trailer flatbed deck */}
          <rect x="5" y="32" width="76" height="4.5" rx="1" fill="#7c5c3c" stroke="#1e293b" strokeWidth="0.8" />
          <rect x="5" y="34" width="76" height="3" fill={body} />
          {/* Front headboard */}
          <rect x="77" y="16" width="3.5" height="18" fill={body} stroke="#1e293b" strokeWidth="0.8" />
          {/* Retracted landing gear */}
          <rect x="64" y="36.5" width="3" height="5" fill="#0f172a" />
          {/* Underrun guard */}
          <rect x="44" y="39" width="18" height="2.5" rx="1" fill="#334155" />
        </g>
      ) : vehicle.type === 'flatbed' ? (
        <g>
          <rect x="10" y="32" width="66" height="4.5" fill="#7c5c3c" />
          <rect x="10" y="34" width="66" height="2.5" fill={body} />
          <rect x="72" y="17" width="3.5" height="17" fill={body} />
        </g>
      ) : isContainer ? (
        <g>
          <rect x="9" y="10" width="68" height="27" rx="1.5" fill={body} stroke="#0f172a" strokeWidth="1" />
          {/* Corrugation ribs */}
          {[16, 24, 32, 40, 48, 56, 64, 71].map((rx) => (
            <line key={rx} x1={rx} y1="12" x2={rx} y2="35" stroke="rgba(15,23,42,0.28)" strokeWidth="1.2" />
          ))}
          <rect x="18" y="19" width="50" height="7" rx="1" fill="rgba(255,255,255,0.2)" />
        </g>
      ) : (
        <g>
          {/* Covered / Open wooden folk-art cargo bed */}
          <rect
            x="10"
            y={vehicle.type === 'open_bed' ? '26' : '22'}
            width="67"
            height={vehicle.type === 'open_bed' ? '11' : '15'}
            rx="1"
            fill={body}
            stroke="#0f172a"
            strokeWidth="0.9"
          />
          {vehicle.folkArt && (
            <>
              <rect
                x="11"
                y={vehicle.type === 'open_bed' ? '29' : '27'}
                width="65"
                height="2.5"
                fill="#facc15"
              />
              <circle cx="28" cy={vehicle.type === 'open_bed' ? '31' : '29'} r="2.2" fill="#f43f5e" />
              <circle cx="44" cy={vehicle.type === 'open_bed' ? '31' : '29'} r="2.2" fill="#22c55e" />
              <circle cx="60" cy={vehicle.type === 'open_bed' ? '31' : '29'} r="2.2" fill="#f43f5e" />
            </>
          )}
          {/* Arched woven tarpaulin hood */}
          {vehicle.type !== 'open_bed' && (
            <path
              d="M9,23 Q10,9 26,9 L62,9 Q76,9 77,23 Z"
              fill={tarp}
              stroke="#0f172a"
              strokeWidth="0.8"
            />
          )}
        </g>
      )}

      {/* ========== CAB (BONNET PICKUP VS CAB-OVER) ========== */}
      {isBonnet ? (
        <g>
          <path
            d="M78,37 L78,18 Q78,15 82,15 L93,15 L99,24 L110,25 Q113,25.5 113,29 L113,37 Z"
            fill={cab}
            stroke="#0f172a"
            strokeWidth="0.9"
          />
          <polygon points="84,18 92,18 96,24 84,24" fill="#1e293b" />
          <rect x="109" y="29" width="4" height="3.5" rx="0.5" fill="#fef08a" />
          <rect x="109" y="34" width="5" height="3.5" rx="1" fill="#0f172a" />
        </g>
      ) : (
        <g>
          {/* Aero roof fairing for high-roof / prime mover */}
          {isHighRoof && (
            <path d="M81,13 L84,8 L101,10 L105,13 Z" fill={cab} stroke="#0f172a" strokeWidth="0.8" />
          )}
          <path
            d={
              isHighRoof
                ? 'M80,37 L80,14 Q80,11 84,11 L103,11 Q107,11 108,16 L110,25 L110,37 Z'
                : 'M80,37 L80,18 Q80,14 84,14 L102,14 Q106,14 107,18 L109,26 L109,37 Z'
            }
            fill={cab}
            stroke="#0f172a"
            strokeWidth="0.9"
          />
          {/* Windshield + side window */}
          <path
            d={isHighRoof ? 'M88,16 L104,16 L106,24 L88,24 Z' : 'M88,18 L103,18 L105,25 L88,25 Z'}
            fill="#1e293b"
          />
          {/* Headlight & front bumper */}
          <rect x="106" y="30" width="3.5" height="3.5" rx="0.5" fill="#fef08a" />
          <rect x="106" y="34.5" width="5" height="3.5" rx="1" fill="#0f172a" />
          {vehicle.folkArt && <rect x="81" y="27" width="26" height="2" fill="#f43f5e" />}
        </g>
      )}

      {/* ========== WHEELS & RIMS ========== */}
      {wheelXs.map((wx, i) => (
        <g key={`${wx}-${i}`}>
          <circle cx={wx} cy="42" r="6.8" fill="#0f172a" stroke="#334155" strokeWidth="1" />
          <circle cx={wx} cy="42" r="3.4" fill="#94a3b8" />
          <circle cx={wx} cy="42" r="1.4" fill="#1e293b" />
        </g>
      ))}
    </svg>
  );
};
