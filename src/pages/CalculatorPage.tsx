import { useState } from 'react';
import { Link } from 'react-router-dom';
import { AircraftConfig } from '@/components/AircraftConfig';
import { LoadingTable } from '@/components/LoadingTable';
import { CGEnvelopeChart } from '@/components/CGEnvelopeChart';
import { CalculationBreakdown } from '@/components/CalculationBreakdown';
import { SpotlightTour } from '@/components/tour/SpotlightTour';
import { useCalculation } from '@/hooks/useCalculation';
import { useTourState } from '@/hooks/useTourState';
import { tourSteps } from '@/data/tourSteps';
import { Separator } from '@/components/ui/separator';
import { Button } from '@/components/ui/button';
import { BookOpen, HelpCircle, Gauge, RotateCcw, Home } from 'lucide-react';

const registrations = ['SX-AEN', 'SX-AEO', 'SX-AET', 'SX-AEU', 'SX-KOZ', 'SX-MAX', 'SX-TVP'];

interface WeighingRecord {
  serial: string;
  bemKg: number;
  emptyCgM: number;
  reportMaxAuwKg: number;
  report: string;
}

function readWeighingRecords(raw: string): Record<string, WeighingRecord> {
  const data: unknown = JSON.parse(raw);
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    throw new Error('Expected weighing records keyed by registration.');
  }
  const records = Object.entries(data).map(([tail, value]) => {
    const record = value as Partial<WeighingRecord> | null;
    if (!registrations.includes(tail) || !record ||
        typeof record.serial !== 'string' || typeof record.report !== 'string' ||
        typeof record.bemKg !== 'number' || !Number.isFinite(record.bemKg) || record.bemKg <= 0 ||
        typeof record.emptyCgM !== 'number' || !Number.isFinite(record.emptyCgM) || record.emptyCgM <= 0 ||
        (record.reportMaxAuwKg !== 1280 && record.reportMaxAuwKg !== 1310) ||
        record.bemKg >= record.reportMaxAuwKg) {
      throw new Error('Invalid weighing record for ' + tail);
    }
    return [tail, record as WeighingRecord] as const;
  });
  if (records.length === 0) throw new Error('The file has no weighing records.');
  return Object.fromEntries(records);
}

export function CalculatorPage() {
  const [records, setRecords] = useState<Record<string, WeighingRecord>>({});
  const [importStatus, setImportStatus] = useState('');

  const [registration, setRegistration] = useState('');
  const {
    config,
    loading,
    visibleStations,
    result,
    setBemMass,
    setBemCg,
    toggleMod,
    setTankConfig,
    setStationMass,
    setTakeoffFuel,
    setTripFuel,
    resetAll,
  } = useCalculation();

  const record = records[registration];
  const tour = useTourState(tourSteps.length);

  const hasLoading =
    result.zfm.mass !== config.bemMass || result.tom.mass !== result.zfm.mass;

  return (
    <div className="min-h-screen bg-background">
      <header className="border-b bg-card" data-tour="header">
        <div className="max-w-7xl mx-auto px-4 py-4 flex items-center justify-between">
          <div>
            <h1 className="text-xl font-bold">DA40 NG Mass & Balance</h1>
            <p className="text-sm text-muted-foreground">
              AFM Doc. #6.01.15-E Rev.3
            </p>
          </div>
          <div className="flex items-center gap-2">
            <Button variant="ghost" size="sm" onClick={() => { setRegistration(''); resetAll(); }} aria-label="Reset all data">
              <RotateCcw className="mr-2 h-4 w-4" />
              Reset
            </Button>
            <Button variant="ghost" size="sm" onClick={tour.start} aria-label="Start tour" data-tour="tour-button">
              <HelpCircle className="mr-2 h-4 w-4" />
              How to use
            </Button>
            <Button variant="outline" asChild>
              <Link to="/performance">
                <Gauge className="mr-2 h-4 w-4" />
                Performance
              </Link>
            </Button>
            <Button variant="outline" asChild data-tour="learn-button">
              <Link to="/learn">
                <BookOpen className="mr-2 h-4 w-4" />
                Learn M&B
              </Link>
            </Button>
            <Button variant="outline" asChild>
              <Link to="/">
                <Home className="mr-2 h-4 w-4" />
                Home
              </Link>
            </Button>
          </div>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-4 py-6 space-y-6">
        <div className="space-y-2 rounded-md border bg-card p-4">
          <label className="block space-y-1 text-sm">
            <span>Egnatia aircraft</span>
            <select className="block rounded-md border bg-background p-2" value={registration}
              onChange={(event) => {
                if (event.target.value === registration) return;
                resetAll();
                setRegistration(event.target.value);
              }}>
              <option value="">Manual configuration</option>
              {registrations.map((tail) => <option key={tail} value={tail}>{tail}</option>)}
            </select>
          </label>
          <label className="block space-y-1 text-sm">
            <span>Import local weighing data</span>
            <input className="block" type="file" accept=".json,application/json"
              onChange={async (event) => {
                const file = event.target.files?.[0];
                event.target.value = '';
                if (!file) return;
                try {
                  const imported = readWeighingRecords(await file.text());
                  setRecords(imported);
                  setImportStatus('Loaded ' + Object.keys(imported).length + ' weighing records.');
                } catch {
                  setImportStatus('Import failed. Check the weighing data file and try again.');
                }
              }} />
          </label>
          {importStatus && <p role="status" className="text-sm">{importStatus}</p>}
          {record ? (
            <div className="space-y-2 text-sm">
              <p>{record.serial} · {record.report}</p>
              <p>Report values: {record.bemKg} kg empty mass, {record.emptyCgM.toFixed(3)} m empty CG, {record.reportMaxAuwKg} kg maximum all-up weight.</p>
              <Button type="button" variant="outline" onClick={() => {
                setBemMass(record.bemKg);
                setBemCg(record.emptyCgM);
              }}>Apply reported empty mass and CG</Button>
              <p className="text-muted-foreground">Confirm the report is current. Set tanks, modifications and applicable limits using the aircraft AFM.</p>
            </div>
          ) : registration && (
            <p className="text-sm text-muted-foreground">
              Import the weighing data or enter current empty mass and CG below.
            </p>
          )}
          <p className="text-sm font-medium">Training draft. Verify calculations against the applicable aircraft AFM before flight.</p>
        </div>
        <AircraftConfig
          config={config}
          onBemMassChange={setBemMass}
          onBemCgChange={setBemCg}
          onToggleMod={toggleMod}
          onTankChange={setTankConfig}
        />

        {/* Form + Envelope side by side */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
          <LoadingTable
            config={config}
            loading={loading}
            visibleStations={visibleStations}
            result={result}
            hasLoading={hasLoading}
            onStationMassChange={setStationMass}
            onTakeoffFuelChange={setTakeoffFuel}
            onTripFuelChange={setTripFuel}
          />
          <div className="lg:sticky lg:top-6" data-tour="cg-envelope">
            <CGEnvelopeChart config={config} result={result} />
          </div>
        </div>

        {/* Calculation breakdown — only when there's data */}
        {hasLoading && (
          <CalculationBreakdown
            config={config}
            loading={loading}
            visibleStations={visibleStations}
            result={result}
          />
        )}

        <Separator />
        <footer className="text-center text-xs text-muted-foreground pb-4 space-y-2" data-tour="footer-disclaimer">
          <p>
            For training purposes only. Always verify all data with the Aircraft Flight Manual for your specific aircraft.
          </p>
          <p>
            The pilot-in-command is solely responsible for verifying mass and balance before every flight.
          </p>
        </footer>
      </main>

      <SpotlightTour
        steps={tourSteps}
        isActive={tour.isActive}
        currentStep={tour.currentStep}
        totalSteps={tour.totalSteps}
        onNext={tour.next}
        onPrev={tour.prev}
        onStop={tour.stop}
      />
    </div>
  );
}
