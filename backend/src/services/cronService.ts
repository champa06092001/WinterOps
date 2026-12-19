import cron from 'node-cron';
import { env } from '../config/env.js';
import { refreshAllDistrictsFromOpenMeteo } from './weatherService.js';

export function startWeatherCron(): void {
  // Fetch live Open-Meteo data immediately on server startup so UI shows real-time weather
  void refreshAllDistrictsFromOpenMeteo()
    .then((updated) => {
      console.log(`[WeatherStartup] Loaded live Open-Meteo data for ${updated} districts.`);
    })
    .catch((err) => {
      console.error('[WeatherStartup] Failed initial Open-Meteo fetch:', err);
    });

  if (!env.ENABLE_WEATHER_CRON) return;

  // Poll Open-Meteo every 15 minutes (pre-production replacement for EventBridge + Lambda)
  cron.schedule('*/15 * * * *', async () => {
    try {
      const updated = await refreshAllDistrictsFromOpenMeteo();
      console.log(`[WeatherCron] Refreshed ${updated} districts from Open-Meteo.`);
    } catch (err) {
      console.error('[WeatherCron] Failed to refresh districts:', err);
    }
  });
}
