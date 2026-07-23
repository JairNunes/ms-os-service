export interface IProcessedMessageRepository {
  has(messageId: string): Promise<boolean>;
  markProcessed(data: {
    messageId: string;
    type: string;
    sagaId: string;
  }): Promise<void>;
}
