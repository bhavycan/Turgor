'use client';
import { useRef } from 'react';
import { gsap } from '@/lib/gsap';
import { DUR, STAGGER } from '@/lib/motion-tokens';
import { countUp, useMotionGSAP } from '@/components/motion/useMotionGSAP';

const ROWS = [
  { pin: 'GPIO 34', color: '#6FD3E0', sensor: 'Capacitive soil moisture v2.0', reads: 'Water in the root zone', from: 50, to: 90 },
  { pin: 'GPIO 21, 22', color: '#B9A6FF', sensor: 'AHT10', reads: 'Air temperature and humidity', from: 100, to: 120 },
  { pin: 'GPIO 21, 22', color: '#F2C14E', sensor: 'BH1750', reads: 'Light in lux, and daily light hours', from: 90, to: 140 },
  { pin: 'GPIO 4', color: '#D9A47A', sensor: 'DS18B20 waterproof probe', reads: 'Root temperature', from: 80, to: 120 },
  { pin: '3V3, GND', color: '#8FAA9C', sensor: 'Wires and a 4.7 kΩ resistor', reads: 'Pull-up for the probe', from: 30, to: 50 },
];

export function Kit() {
  const ref = useRef<HTMLElement>(null);

  // 5.3: rows rise 26 px with fade, stagger 0.08, once; each price counts up from 0.
  useMotionGSAP((reduced) => {
    if (reduced) return;
    const counters = gsap.utils.toArray<HTMLElement>('[data-count]');
    gsap.from('.kit-table tbody tr', {
      y: 26, autoAlpha: 0, duration: DUR.reveal, ease: 'sap', stagger: STAGGER.items,
      scrollTrigger: { trigger: '.kit-table', start: 'top 80%', once: true },
      onStart: () => counters.forEach((el, i) => countUp(el, Number(el.dataset.count), { duration: 1, delay: i * STAGGER.items })),
    });
    return () => counters.forEach((el) => { el.textContent = el.dataset.count!; });
  }, ref, [], { defer: true });

  return (
    <section className="kit" id="kit" ref={ref}>
      <div className="wrap kit-grid">
        <div>
          <h2 className="h2 reveal-words">Four sensors. One ESP32. About ₹450.</h2>
          <p className="muted kit-note">Two sensors share the same two I2C pins. The soil probe sits on an ADC1 pin, so it keeps working while Wi-Fi is on.</p>
        </div>
        <div className="table-scroll">
          <table className="kit-table">
            <thead><tr><th>ESP32 pin</th><th>Sensor</th><th>What it reads</th><th className="num">Price</th></tr></thead>
            <tbody>
              {ROWS.map((r) => (
                <tr key={r.sensor}>
                  <td className="pin" style={{ color: r.color }}>{r.pin}</td>
                  <td>{r.sensor}</td>
                  <td className="muted">{r.reads}</td>
                  <td className="num">₹<span data-count={r.from}>{r.from}</span>–{r.to}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </section>
  );
}
