import { supabase } from "@/lib/supabase";

export const communicationService = {
  async enqueueNotification(slug: string, payload: any, recipientId?: string) {
    const { data, error } = await supabase
      .from('notification_queue')
      .insert({
        template_slug: slug,
        payload,
        recipient_id: recipientId,
        status: 'PENDING'
      });
    if (error) throw error;
    return data;
  },

  async broadcastNotification(notification: { title: string; message: string; type: string; recipient_id?: string }) {
    // Save to historical notifications table (aligned with DB schema)
    const { data, error } = await supabase
      .from('notifications')
      .insert({
        institution_id: '00000000-0000-0000-0000-000000000001',
        sender_id: notification.recipient_id || 'aa000000-0000-0000-0000-000000000001',
        title: notification.title,
        message: notification.message,
        category: notification.type || 'GENERAL',
        priority: 'NORMAL'
      });
    
    if (error) throw error;

    // Also drop into the transactional queue
    await this.enqueueNotification('security_alert', { 
        title: notification.title, 
        message: notification.message 
    }, notification.recipient_id);

    return data;
  },

  async getNotifications(_recipientId?: string) {
    const { data, error } = await supabase
      .from('notifications')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(10);
    if (error) throw error;
    return data;
  }
};
