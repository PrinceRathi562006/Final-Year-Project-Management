import { createAsyncThunk, createSlice } from "@reduxjs/toolkit";
import { axiosInstance } from "../../lib/axios";
import { toast } from "react-toastify";

export const fetchStudentNotifications = createAsyncThunk(
  "notification/fetchStudentNotifications",
  async (_, thunkAPI) => {
    try {
      const response = await axiosInstance.get("/student/notifications");
      return response.data.data ?? { notifications: [], unreadCount: 0 };
    } catch (error) {
      return thunkAPI.rejectWithValue(
        error.response?.data?.message || error.response?.data?.error || "Could not load notifications.",
      );
    }
  },
);

export const markNotificationRead = createAsyncThunk("notification/markRead", async (id, thunkAPI) => {
  try {
    await axiosInstance.patch(`/notifications/${encodeURIComponent(id)}/read`);
    return id;
  } catch (error) {
    return thunkAPI.rejectWithValue(error.response?.data?.message || "Could not mark notification as read.");
  }
});

export const markAllNotificationsRead = createAsyncThunk("notification/markAllRead", async (_, thunkAPI) => {
  try {
    await axiosInstance.patch("/notifications/read-all");
    return true;
  } catch (error) {
    return thunkAPI.rejectWithValue(error.response?.data?.message || "Could not mark notifications as read.");
  }
});

const notificationSlice = createSlice({
  name: "notification",
  initialState: {
    list: [],
    unreadCount: 0,
    readCount: 0,
    highPriorityMessages: 0,
    thisWeekNotifications: 0,
    loading: false,
    error: null,
  },
  reducers: {},
  extraReducers: (builder) => {
    builder
      .addCase(fetchStudentNotifications.pending, (state) => {
        state.loading = true;
        state.error = null;
      })
      .addCase(fetchStudentNotifications.fulfilled, (state, action) => {
        state.loading = false;
        state.list = action.payload.notifications || [];
        state.unreadCount = action.payload.unreadCount ?? state.list.filter((item) => !item.isRead).length;
      })
      .addCase(fetchStudentNotifications.rejected, (state, action) => {
        state.loading = false;
        state.error = action.payload || "Could not load notifications.";
      })
      .addCase(markNotificationRead.fulfilled, (state, action) => {
        const wasUnread = state.list.some((item) => item._id === action.payload && !item.isRead);
        state.list = state.list.map((item) => item._id === action.payload ? { ...item, isRead: true } : item);
        if (wasUnread) state.unreadCount = Math.max(0, state.unreadCount - 1);
      })
      .addCase(markNotificationRead.rejected, (_state, action) => {
        toast.error(action.payload || "Could not mark notification as read.");
      })
      .addCase(markAllNotificationsRead.fulfilled, (state) => {
        state.list = state.list.map((item) => ({ ...item, isRead: true }));
        state.unreadCount = 0;
      })
      .addCase(markAllNotificationsRead.rejected, (_state, action) => {
        toast.error(action.payload || "Could not mark notifications as read.");
      });
  },
});

export default notificationSlice.reducer;
