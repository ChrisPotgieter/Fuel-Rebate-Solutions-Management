import React, { useRef, useState } from 'react';
import { toast } from 'sonner';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/primitives/dialog';
import FormButton from '@/components/ui/forms/FormButton';
import { auth, functions } from '@/config/firebase';
import { Timestamp } from 'firebase/firestore';
import { httpsCallable } from 'firebase/functions';
import { read, utils } from 'xlsx';

/* ----------------------------- */
/* Types                         */
/* ----------------------------- */
type ExcelRow = {
  Type?: 'purchase' | 'dispatch';
  Date?: string | number;
  Unit?: string;

  // Shared
  FuelType?: string;
  Quantity?: number | string;

  // Dispatch sheet fields (example files)
  DispenseFrom?: 'storage_unit' | 'transfer_unit';
  Dispense?: number | string;
  Purpose?: string;

  // Dispatch
  DispatchTo?: 'usage_vehicle' | 'transfer_unit';
  Destination?: string;
  VehicleRegistration?: string;
  TransferUnit?: string;
  Driver?: string;
  KmHrReading?: number | string;
  reason1Area?: string;
  reason2Description?: string;
  reason3Produce?: string;

  // Purchase
  Price?: number | string;
  InvoiceNo?: string;
  OrderNumber?: string;
};

type ParsedRow = {
  type: 'purchase' | 'dispatch';
  date: string | number | Date;
  unitName: string;
  quantity: number;
  fuelType: string;

  // Dispatch
  dispenseFrom?: 'storage_unit' | 'transfer_unit';
  purpose?: string;

  // Dispatch
  dispatchTo?: 'usage_vehicle' | 'transfer_unit';
  destination?: string;
  driver?: string;
  kmHrReading?: number;
  reason1Area?: string;
  reason2Description?: string;
  reason3Produce?: string;

  // Purchase
  price?: number;
  invoiceNo?: string;
  orderNumber?: string;
};

type ImportType = 'purchase' | 'dispatch';

type Props = {
  open: boolean;
  onClose: () => void;
  companyId: string;
  userId: string;
  onCompleted?: () => void;
};

type ImportModalProps = Props & {
  importType: ImportType;
};

type PrecheckResult = {
  missingUnits: string[];
  missingVehicles: string[];
  missingTransferUnits: string[];
  missingDrivers: string[];
  ambiguousDrivers: string[];
  missingAreas: string[];
  missingWorkDescriptions: string[];
  missingProductTypes: string[];
};

type ServerValidationRowIssue = {
  rowNumber: number;
  message: string;
};

const getFirstString = (row: any, keys: string[]) => {
  for (const k of keys) {
    const v = row?.[k];
    if (typeof v === 'string' && v.trim().length > 0) return v.trim();
  }
  return '';
};

/* ----------------------------- */
/* Component                     */
/* ----------------------------- */
const TransactionImportModalBase: React.FC<ImportModalProps> = ({
  open,
  onClose,
  companyId,
  userId: _userId,
  onCompleted,
  importType,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [rows, setRows] = useState<ParsedRow[]>([]);
  const [step, setStep] = useState<
    'upload' | 'validating' | 'review' | 'saving'
  >('upload');
  const [loading, setLoading] = useState(false);
  const [precheck, setPrecheck] = useState<PrecheckResult | null>(null);
  const [serverIssues, setServerIssues] = useState<{
    blockedRows: ServerValidationRowIssue[];
    errorRows: ServerValidationRowIssue[];
  } | null>(null);
  const [validationId, setValidationId] = useState<string | null>(null);

  const isBusy = step === 'validating' || step === 'saving' || loading;

  const hasBlockingItems =
    (!!precheck &&
      Object.values(precheck).some((v) => Array.isArray(v) && v.length > 0)) ||
    (!!serverIssues &&
      (serverIssues.blockedRows.length > 0 ||
        serverIssues.errorRows.length > 0));

  const hasMissingMasterData =
    !!precheck &&
    Object.values(precheck).some((v) => Array.isArray(v) && v.length > 0);

  /* ---------------------------------- */
  /* Helpers                            */
  /* ---------------------------------- */

  /* ---------------------------------- */
  /* Parse Excel                        */
  /* ---------------------------------- */
  const handleParseFile = async () => {
    if (!file) return toast.error('Select a file first');

    try {
      setLoading(true);
      setStep('validating');
      setPrecheck(null);
      setServerIssues(null);
      setValidationId(null);

      const currentUser = auth.currentUser;
      if (!currentUser) {
        throw new Error('User not authenticated');
      }

      const buffer = await file.arrayBuffer();
      const workbook = read(buffer);
      const sheet = workbook.Sheets[workbook.SheetNames[0]];
      const data = utils.sheet_to_json<any>(sheet, { defval: '' });

      const parsed: ParsedRow[] = data.map((row: ExcelRow) => {
        const type = importType;

        const dispatchToRaw = (row.DispatchTo ||
          getFirstString(row, ['DispatchTo'])) as any;
        const vehicleRegistration = getFirstString(row, [
          'VehicleRegistration',
          'vehicleRegistration',
          'ToVehicleRegistration',
          'ToVehicle',
          'Vehicle',
        ]);
        const transferUnit = getFirstString(row, [
          'TransferUnit',
          'transferUnit',
          'ToTransferUnit',
          'ToTransfer',
        ]);
        const destinationFromLegacy = getFirstString(row, ['Destination']);

        const inferredDispatchTo = dispatchToRaw
          ? dispatchToRaw
          : vehicleRegistration
            ? 'usage_vehicle'
            : transferUnit
              ? 'transfer_unit'
              : undefined;

        const inferredDestination =
          destinationFromLegacy || vehicleRegistration || transferUnit || '';

        return {
          type,
          date: row.Date ?? '',
          unitName: row.Unit || '',
          quantity: Number((row.Quantity ?? row.Dispense) || 0),
          fuelType: row.FuelType || 'diesel',

          dispenseFrom: row.DispenseFrom,
          purpose: row.Purpose,

          dispatchTo: inferredDispatchTo as any,
          destination: inferredDestination,
          driver: row.Driver,
          kmHrReading: Number(row.KmHrReading || 0),
          reason1Area: row.reason1Area,
          reason2Description: row.reason2Description,
          reason3Produce: row.reason3Produce,

          price: Number(row.Price || 0),
          invoiceNo: row.InvoiceNo,
          orderNumber: row.OrderNumber,
        };
      });

      // Validation
      parsed.forEach((r, i) => {
        if (!r.unitName) throw new Error(`Missing Unit on row ${i + 2}`);

        if (!r.date) throw new Error(`Missing Date on row ${i + 2}`);

        if (!r.quantity || r.quantity <= 0) {
          throw new Error(`Invalid quantity row ${i + 2}`);
        }

        if (r.type === 'purchase') {
          if (!r.price || r.price <= 0)
            throw new Error(`Invalid price row ${i + 2}`);
          if (!r.invoiceNo)
            throw new Error(`Missing invoice number row ${i + 2}`);
        }

        if (r.type === 'dispatch') {
          if (!r.dispenseFrom) {
            throw new Error(`Missing DispenseFrom row ${i + 2}`);
          }

          if (!r.dispatchTo) {
            throw new Error(`Missing DispatchTo row ${i + 2}`);
          }

          if (!r.destination) {
            if (r.dispatchTo === 'usage_vehicle') {
              throw new Error(`Missing vehicle registration row ${i + 2}`);
            }
            if (r.dispatchTo === 'transfer_unit') {
              throw new Error(`Missing transfer unit row ${i + 2}`);
            }
            throw new Error(
              `Missing destination (vehicle registration or transfer unit) row ${i + 2}`,
            );
          }

          if (!r.purpose) {
            throw new Error(`Missing Purpose row ${i + 2}`);
          }

          if (r.kmHrReading === undefined || Number.isNaN(r.kmHrReading)) {
            throw new Error(`Invalid KmHrReading row ${i + 2}`);
          }

          if (!r.reason1Area) {
            throw new Error(`Missing reason1Area row ${i + 2}`);
          }

          if (!r.reason2Description) {
            throw new Error(`Missing reason2Description row ${i + 2}`);
          }

          if (!r.reason3Produce) {
            throw new Error(`Missing reason3Produce row ${i + 2}`);
          }

          if (
            r.dispenseFrom === 'transfer_unit' &&
            r.dispatchTo === 'transfer_unit'
          ) {
            throw new Error(
              `Invalid combination (transfer_unit -> transfer_unit) row ${i + 2}`,
            );
          }
        }
      });

      setRows(parsed);

      const validateCallableName =
        importType === 'purchase'
          ? 'importValidatePurchases'
          : 'importValidateDispenses';

      const validate = httpsCallable(functions, validateCallableName);
      const validatePayload = {
        companyId,
        rows: parsed.map((r) => ({
          type: importType,
          date: parseToFirestoreTimestamp(r.date).toDate().toISOString(),
          unitName: r.unitName,
          quantity: r.quantity,
          fuelType: r.fuelType,
          dispenseFrom: r.dispenseFrom,
          purpose: r.purpose,
          dispatchTo: r.dispatchTo,
          destination: r.destination,
          driver: r.driver,
          kmHrReading: r.kmHrReading,
          reason1Area: r.reason1Area,
          reason2Description: r.reason2Description,
          reason3Produce: r.reason3Produce,
          price: r.price,
          invoiceNo: r.invoiceNo,
          orderNumber: r.orderNumber,
        })),
      };

      const validateResult = await validate(validatePayload);
      const validateData = validateResult.data as any;

      setValidationId((validateData.validationId as string) || null);
      setPrecheck(validateData.missing as PrecheckResult);
      setServerIssues({
        blockedRows: (validateData.blockedRows ||
          []) as ServerValidationRowIssue[],
        errorRows: (validateData.errorRows || []) as ServerValidationRowIssue[],
      });

      setStep('review');
    } catch (err: any) {
      console.error(err);
      toast.error(err.message);
      setStep('upload');
    } finally {
      setLoading(false);
    }
  };

  /* ---------------------------------- */
  /* Save                               */
  /* ---------------------------------- */
  const handleSave = async () => {
    try {
      if (hasBlockingItems) {
        toast.error('Cannot import. Please resolve validation issues first.');
        return;
      }

      if (!validationId) {
        toast.error('Please validate the file again before importing.');
        return;
      }

      setLoading(true);
      setStep('saving');

      const currentUser = auth.currentUser;
      if (!currentUser) {
        throw new Error('User not authenticated');
      }

      const callImportCommit = httpsCallable(
        functions,
        'importCommitTransactions',
      );
      const payload = {
        companyId,
        importType,
        fileName: file?.name || null,
        validationId,
        rows: rows.map((r) => ({
          type: importType,
          date: parseToFirestoreTimestamp(r.date).toDate().toISOString(),
          unitName: r.unitName,
          quantity: r.quantity,

          dispenseFrom: r.dispenseFrom,
          purpose: r.purpose,
          dispatchTo: r.dispatchTo,
          destination: r.destination,
          driver: r.driver,
          kmHrReading: r.kmHrReading,
          reason1Area: r.reason1Area,
          reason2Description: r.reason2Description,
          reason3Produce: r.reason3Produce,

          price: r.price,
          invoiceNo: r.invoiceNo,
          orderNumber: r.orderNumber,
        })),
      };

      const result = await callImportCommit(payload);
      const data = result.data as any;

      toast.success(
        `Transactions imported successfully (${data.rowsCreated} created, ${data.rowsSkippedDuplicates} skipped as duplicates)`,
      );
      setRows([]);
      setFile(null);
      setPrecheck(null);
      setServerIssues(null);
      setValidationId(null);
      setStep('upload');
      onCompleted?.();
      onClose();
    } catch (err: any) {
      console.error(err);
      toast.error(err?.message || 'Import failed');
      setStep('review');
    } finally {
      setLoading(false);
    }
  };

  /* ---------------------------------- */
  /* UI                                 */
  /* ---------------------------------- */
  return (
    <Dialog
      open={open}
      onOpenChange={(nextOpen) => {
        if (!nextOpen && isBusy) return;
        onClose();
      }}
    >
      <DialogContent className="w-[calc(100vw-1.5rem)] max-w-[calc(100vw-1.5rem)] sm:max-w-5xl max-h-[90vh] overflow-y-auto p-4 sm:p-6">
        <DialogHeader>
          <DialogTitle>
            {importType === 'purchase'
              ? 'Import Purchases'
              : 'Import Dispenses'}
          </DialogTitle>
        </DialogHeader>

        <div className="space-y-2 sm:space-y-3">
          <p className="text-sm text-gray-600">
            Upload an Excel/CSV file to bulk import{' '}
            {importType === 'purchase' ? 'purchase' : 'dispatch'} transactions.
            The importer will validate the file and then save the parsed rows.
          </p>
          <div className="flex flex-wrap gap-3">
            {importType === 'purchase' ? (
              <a
                href="/purchase_transactions.xlsx"
                download
                className="text-sm text-blue-600 underline"
              >
                Download purchase example (.xlsx)
              </a>
            ) : (
              <a
                href="/dispatch_transactions_template.xlsx"
                download
                className="text-sm text-blue-600 underline"
              >
                Download dispatch template (.xlsx)
              </a>
            )}
          </div>
        </div>

        {step === 'upload' && (
          <>
            <div className="space-y-3 sm:space-y-4">
              <input
                ref={fileInputRef}
                type="file"
                accept=".xls,.xlsx,.csv"
                className="hidden"
                onChange={(e) => setFile(e.target.files?.[0] || null)}
              />

              <div className="w-full">
                <div className="flex w-full flex-col sm:flex-row items-stretch gap-2 sm:gap-0">
                  <input
                    value={file ? file.name : ''}
                    readOnly
                    placeholder="No file selected"
                    className="h-11 sm:h-10 w-full flex-1 rounded-md sm:rounded-l-md sm:rounded-r-none border border-gray-300 bg-white px-4 text-base sm:text-sm text-gray-900"
                  />
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    disabled={loading}
                    className="h-11 sm:h-10 whitespace-nowrap rounded-md sm:rounded-r-md sm:rounded-l-none bg-primary px-4 text-base sm:text-sm font-medium text-white hover:bg-black transition disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    Browse
                  </button>
                </div>

                <div className="mt-1 flex items-center justify-between">
                  <div className="text-xs text-gray-600">
                    {file ? `${(file.size / 1024).toFixed(1)} KB` : ''}
                  </div>
                  {file && (
                    <button
                      type="button"
                      className="text-xs text-red-600 underline"
                      disabled={loading}
                      onClick={() => {
                        setFile(null);
                        if (fileInputRef.current) {
                          fileInputRef.current.value = '';
                        }
                        setRows([]);
                        setPrecheck(null);
                        setServerIssues(null);
                        setValidationId(null);
                        setStep('upload');
                      }}
                    >
                      Remove file
                    </button>
                  )}
                </div>
              </div>

              <FormButton
                label="Validate File"
                onClick={handleParseFile}
                disabled={loading || !file}
                className="w-full sm:w-auto"
              />
            </div>
          </>
        )}

        {step === 'validating' && (
          <div className="space-y-4">
            <div className="flex items-center gap-3">
              <div className="animate-spin rounded-full h-6 w-6 border-b-2 border-primary" />
              <div className="text-sm font-medium text-gray-900">
                Validating file...
              </div>
            </div>
            <div className="text-sm text-gray-600">
              This may take a while. Please be patient and don&apos;t close the
              browser.
            </div>
            <div className="w-full h-2 rounded bg-gray-200 overflow-hidden">
              <div className="h-2 w-full bg-primary/60 animate-pulse" />
            </div>
          </div>
        )}

        {step === 'review' && (
          <>
            <div className="space-y-3">
              {hasMissingMasterData && (
                <div className="border border-red-200 bg-red-50 rounded-md p-3 text-sm text-red-700">
                  This import is blocked until all missing master data is
                  resolved.
                </div>
              )}

              {serverIssues &&
                (serverIssues.errorRows.length > 0 ||
                  serverIssues.blockedRows.length > 0) && (
                  <div className="border border-red-200 bg-red-50 rounded-md p-3 text-sm text-red-700">
                    Server validation found issues.
                    {serverIssues.blockedRows.length > 0 && (
                      <div>Blocked rows: {serverIssues.blockedRows.length}</div>
                    )}
                    {serverIssues.errorRows.length > 0 && (
                      <div>Error rows: {serverIssues.errorRows.length}</div>
                    )}
                    {(serverIssues.blockedRows.length > 0 ||
                      serverIssues.errorRows.length > 0) && (
                      <div className="mt-2 space-y-1">
                        {[
                          ...serverIssues.errorRows,
                          ...serverIssues.blockedRows,
                        ]
                          .slice(0, 8)
                          .map((issue, idx) => (
                            <div key={idx}>
                              Row {issue.rowNumber}: {issue.message}
                            </div>
                          ))}
                      </div>
                    )}
                  </div>
                )}

              {precheck && !hasBlockingItems && (
                <div className="inline-flex items-center">
                  <span className="inline-flex items-center px-3 py-1 rounded-full text-sm font-medium bg-green-100 text-green-800">
                    Ready to import
                  </span>
                </div>
              )}

              {precheck && (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {precheck.missingUnits.length > 0 && (
                    <div className="border rounded-md p-3">
                      <div className="text-sm font-medium">Missing units</div>
                      <div className="text-sm text-gray-700">
                        {precheck.missingUnits.join(', ')}
                      </div>
                    </div>
                  )}

                  {precheck.missingVehicles.length > 0 && (
                    <div className="border rounded-md p-3">
                      <div className="text-sm font-medium">
                        Missing vehicles
                      </div>
                      <div className="text-sm text-gray-700">
                        {precheck.missingVehicles.join(', ')}
                      </div>
                    </div>
                  )}

                  {precheck.missingTransferUnits.length > 0 && (
                    <div className="border rounded-md p-3">
                      <div className="text-sm font-medium">
                        Missing transfer units
                      </div>
                      <div className="text-sm text-gray-700">
                        {precheck.missingTransferUnits.join(', ')}
                      </div>
                    </div>
                  )}

                  {precheck.missingDrivers.length > 0 && (
                    <div className="border rounded-md p-3">
                      <div className="text-sm font-medium">Missing drivers</div>
                      <div className="text-sm text-gray-700">
                        {precheck.missingDrivers.join(', ')}
                      </div>
                    </div>
                  )}

                  {precheck.ambiguousDrivers.length > 0 && (
                    <div className="border rounded-md p-3">
                      <div className="text-sm font-medium">
                        Ambiguous driver names
                      </div>
                      <div className="text-sm text-gray-700">
                        {precheck.ambiguousDrivers.join(', ')}
                      </div>
                    </div>
                  )}

                  {precheck.missingAreas.length > 0 && (
                    <div className="border rounded-md p-3">
                      <div className="text-sm font-medium">Missing areas</div>
                      <div className="text-sm text-gray-700">
                        {precheck.missingAreas.join(', ')}
                      </div>
                    </div>
                  )}

                  {precheck.missingWorkDescriptions.length > 0 && (
                    <div className="border rounded-md p-3">
                      <div className="text-sm font-medium">
                        Missing work descriptions
                      </div>
                      <div className="text-sm text-gray-700">
                        {precheck.missingWorkDescriptions.join(', ')}
                      </div>
                    </div>
                  )}

                  {precheck.missingProductTypes.length > 0 && (
                    <div className="border rounded-md p-3">
                      <div className="text-sm font-medium">
                        Missing product types
                      </div>
                      <div className="text-sm text-gray-700">
                        {precheck.missingProductTypes.join(', ')}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>

            <div className="space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 sm:gap-4">
                <p className="text-sm text-gray-700">
                  {rows.length} row{rows.length === 1 ? '' : 's'} parsed
                </p>
                <div className="flex w-full sm:w-auto flex-col sm:flex-row gap-2">
                  <FormButton
                    label="Back"
                    onClick={() => {
                      setStep('upload');
                      setPrecheck(null);
                    }}
                    disabled={loading}
                    className="w-full sm:w-auto"
                  />
                  <FormButton
                    label="Import"
                    onClick={handleSave}
                    disabled={loading || hasBlockingItems}
                    className="w-full sm:w-auto"
                  />
                  <FormButton
                    label="Cancel"
                    onClick={() => {
                      setPrecheck(null);
                      onClose();
                    }}
                    disabled={loading}
                    className="w-full sm:w-auto"
                  />
                </div>
              </div>

              <div className="border rounded-md overflow-auto max-h-[60vh]">
                <table className="min-w-full text-sm">
                  <thead className="bg-gray-50 sticky top-0">
                    {importType === 'purchase' ? (
                      <tr className="text-left">
                        <th className="px-3 py-2">Row</th>
                        <th className="px-3 py-2">Date</th>
                        <th className="px-3 py-2">Order #</th>
                        <th className="px-3 py-2">Unit</th>
                        <th className="px-3 py-2">Quantity</th>
                        <th className="px-3 py-2">Fuel</th>
                        <th className="px-3 py-2">Price</th>
                        <th className="px-3 py-2">Invoice</th>
                      </tr>
                    ) : (
                      <tr className="text-left">
                        <th className="px-3 py-2">Row</th>
                        <th className="px-3 py-2">Date</th>
                        <th className="px-3 py-2">Order #</th>
                        <th className="px-3 py-2">From</th>
                        <th className="px-3 py-2">Unit</th>
                        <th className="px-3 py-2">To</th>
                        <th className="px-3 py-2">Vehicle Reg</th>
                        <th className="px-3 py-2">Transfer Unit</th>
                        <th className="px-3 py-2">Driver</th>
                        <th className="px-3 py-2">Qty</th>
                        <th className="px-3 py-2">Purpose</th>
                        <th className="px-3 py-2">KM/HR</th>
                      </tr>
                    )}
                  </thead>
                  <tbody className="divide-y">
                    {rows.map((r: ParsedRow, idx: number) => (
                      <tr key={idx} className="align-top">
                        <td className="px-3 py-2 text-gray-500">{idx + 2}</td>
                        <td className="px-3 py-2">
                          {parseToFirestoreTimestamp(r.date)
                            .toDate()
                            .toLocaleDateString()}
                        </td>
                        {importType === 'purchase' ? (
                          <>
                            <td className="px-3 py-2">{r.orderNumber ?? ''}</td>
                            <td className="px-3 py-2">{r.unitName}</td>
                            <td className="px-3 py-2">{r.quantity}</td>
                            <td className="px-3 py-2">{r.fuelType ?? ''}</td>
                            <td className="px-3 py-2">{r.price ?? ''}</td>
                            <td className="px-3 py-2">{r.invoiceNo ?? ''}</td>
                          </>
                        ) : (
                          <>
                            <td className="px-3 py-2">{r.orderNumber ?? ''}</td>
                            <td className="px-3 py-2">
                              {r.dispenseFrom ?? ''}
                            </td>
                            <td className="px-3 py-2">{r.unitName}</td>
                            <td className="px-3 py-2">{r.dispatchTo ?? ''}</td>
                            <td className="px-3 py-2">
                              {r.dispatchTo === 'usage_vehicle'
                                ? (r.destination ?? '')
                                : ''}
                            </td>
                            <td className="px-3 py-2">
                              {r.dispatchTo === 'transfer_unit'
                                ? (r.destination ?? '')
                                : ''}
                            </td>
                            <td className="px-3 py-2">{r.driver ?? ''}</td>
                            <td className="px-3 py-2">{r.quantity}</td>
                            <td className="px-3 py-2">{r.purpose ?? ''}</td>
                            <td className="px-3 py-2">{r.kmHrReading ?? ''}</td>
                          </>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </>
        )}

        {step === 'saving' && (
          <div className="space-y-4">
            <div className="flex items-center gap-3">
              <div className="animate-spin rounded-full h-6 w-6 border-b-2 border-primary" />
              <div className="text-sm font-medium text-gray-900">
                Importing transactions...
              </div>
            </div>
            <div className="text-sm text-gray-600">
              This may take a while. Please be patient and don&apos;t close the
              browser.
            </div>
            <div className="w-full h-2 rounded bg-gray-200 overflow-hidden">
              <div className="h-2 w-full bg-primary/60 animate-pulse" />
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
};

export const PurchaseImportModal: React.FC<Props> = (props) => (
  <TransactionImportModalBase {...props} importType="purchase" />
);

export const DispatchImportModal: React.FC<Props> = (props) => (
  <TransactionImportModalBase {...props} importType="dispatch" />
);

export default TransactionImportModalBase;

/* ----------------------------- */
/* Date Helper                   */
/* ----------------------------- */
function parseToFirestoreTimestamp(value: any): Timestamp {
  let jsDate: Date;

  if (value instanceof Date) {
    jsDate = value;
  } else if (typeof value === 'number') {
    jsDate = new Date((value - 25569) * 86400 * 1000);
  } else {
    const raw = String(value || '').trim();
    if (!raw) {
      throw new Error('Invalid date');
    }

    // ISO / RFC 3339: 2026-01-31 or 2026-01-31T10:35:00Z
    const isoLike = raw.match(
      /^(\d{4})-(\d{2})-(\d{2})(?:[T\s](\d{2}):(\d{2})(?::(\d{2}))?)?/,
    );
    if (isoLike) {
      const y = Number(isoLike[1]);
      const m = Number(isoLike[2]);
      const d = Number(isoLike[3]);
      const hh = isoLike[4] !== undefined ? Number(isoLike[4]) : null;
      const mm = isoLike[5] !== undefined ? Number(isoLike[5]) : null;
      const ss = isoLike[6] !== undefined ? Number(isoLike[6]) : null;

      // If the user only provided a date (no time), treat it as UTC midnight to avoid timezone day-shift.
      if (hh === null || mm === null) {
        jsDate = new Date(Date.UTC(y, m - 1, d));
      } else {
        jsDate = new Date(y, m - 1, d, hh, mm, ss ?? 0);
      }
    } else {
      // D/M/Y (slash or dash) e.g. 31/01/2026
      const parts = raw.split(/[\/\-]/).map((p) => Number(p));
      if (parts.length >= 3 && parts.every((n) => Number.isFinite(n))) {
        const [d, m, y] = parts;
        jsDate = new Date(Date.UTC(y, m - 1, d));
      } else {
        // Last resort (browser parsing)
        const d = new Date(raw);
        if (Number.isNaN(d.getTime())) {
          throw new Error(`Invalid date: ${raw}`);
        }
        jsDate = d;
      }
    }
  }

  return Timestamp.fromDate(jsDate);
}
