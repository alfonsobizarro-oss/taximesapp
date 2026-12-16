"use client";
import {useState} from 'react';
import {vehicleImageSrc} from '@/lib/vehicle-image';

export default function VehiclePhoto({model, large = false}: {model?: string | null; large?: boolean}) {
  const [failed, setFailed] = useState(false);
  const label = model || 'Taxi Taximés';
  if (failed) return <span className={'vehicle-photo fallback' + (large ? ' large' : '')} role="img" aria-label={label}>🚕<small>{label}</small></span>;
  return <img className={'vehicle-photo' + (large ? ' large' : '')} src={vehicleImageSrc(model)} alt={label}
    loading="lazy" onError={() => setFailed(true)}/>;
}
