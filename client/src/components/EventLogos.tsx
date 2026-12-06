import React from 'react';
import { BoothSettings } from '../types/lead';
import { resolveLogoUrl } from '../services/api';

interface EventLogosProps {
  settings: BoothSettings;
  imgStyle: React.CSSProperties;
  /** Wraps the logos; nothing is rendered when the event has no logos. */
  containerStyle?: React.CSSProperties;
}

/** The event's uploaded logos (0–2). Renders nothing when there are none. */
export const EventLogos: React.FC<EventLogosProps> = ({ settings, imgStyle, containerStyle }) => {
  const logos = settings.logo_urls || [];
  if (logos.length === 0) return null;
  const images = logos.map((url, i) => (
    <img key={url + i} src={resolveLogoUrl(url)} alt={`${settings.company_name} logo ${i + 1}`} style={imgStyle} />
  ));
  return containerStyle ? <div style={containerStyle}>{images}</div> : <>{images}</>;
};
