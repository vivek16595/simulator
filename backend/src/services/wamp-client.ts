import { config } from '../config/index.js';
import { BarcodeScanRecord } from '../models/types.js';

export class WampClientService {
  private isDisabled: boolean;
  private wampUrl: string;
  private realm: string;
  private scanHistory: BarcodeScanRecord[] = [];

  constructor(options?: { disabled?: boolean; url?: string; realm?: string }) {
    this.isDisabled = options?.disabled ?? config.wamp.disabled;
    this.wampUrl = options?.url ?? config.wamp.url;
    this.realm = options?.realm ?? config.wamp.realm;
  }

  public setDisabled(disabled: boolean) {
    this.isDisabled = disabled;
  }

  public getIsDisabled(): boolean {
    return this.isDisabled;
  }

  /**
   * Publishes a barcode scan to the /barcode topic.
   * Payload contract: { cellId, barcode }
   */
  public async publishBarcode(
    cellId: string,
    barcode: string,
    context?: { queueId?: string; fixtureId?: string; workSN?: string }
  ): Promise<BarcodeScanRecord> {
    const record: BarcodeScanRecord = {
      id: `SCAN-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      cellId,
      barcode,
      scannedAt: new Date().toISOString(),
      publishedSuccessfully: false,
      associatedWorkSN: context?.workSN,
      productionQueueId: context?.queueId
    };

    if (this.isDisabled) {
      record.publishedSuccessfully = false;
      record.reason = 'WAMP disabled';
      this.scanHistory.unshift(record);
      return record;
    }

    // WAMP is enabled, but real publishing is not implemented
    record.publishedSuccessfully = false;
    record.reason = 'WAMP publish not implemented';
    this.scanHistory.unshift(record);
    return record;
  }

  public getScanHistory(): BarcodeScanRecord[] {
    return [...this.scanHistory];
  }
}
