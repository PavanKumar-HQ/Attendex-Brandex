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
    let senderId = notification.recipient_id;
    if (!senderId) {
      const { data: sender } = await supabase
        .from('user_profiles')
        .select('id')
        .in('role', ['PRINCIPAL', 'ADMIN', 'SUPER_ADMIN', 'TEACHER'])
        .limit(1)
        .maybeSingle();
      senderId = sender?.id || 'aa000000-0000-0000-0000-000000000003';
    }

    const { data, error } = await supabase
      .from('notifications')
      .insert({
        institution_id: '00000000-0000-0000-0000-000000000001',
        sender_id: senderId,
        title: notification.title,
        message: notification.message,
        category: notification.type || 'GENERAL',
        priority: 'NORMAL'
      })
      .select()
      .single();
    
    if (error) throw error;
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
