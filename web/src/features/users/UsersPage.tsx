import React, { useState, useEffect } from 'react';
import { toast } from 'sonner';
import { Archive, Search, Shield, User } from 'lucide-react';
import { Card } from '@/components/ui/primitives/card';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/primitives/dialog';
import ConfirmationDialog from '@/components/ui/forms/ConfirmationDialog';
import FormButton from '@/components/ui/forms/FormButton';
import FormInput from '@/components/ui/forms/FormInput';
import DynamicTable from '@/components/ui/data-table/DynamicTable';
import { createEditAction } from '@/components/ui/data-table/DynamicTableHelpers';
import { checkPermission } from '@/services/permissionsService';
import { useAuthStore } from '@/stores/useAuthStore';
import { driverService } from '@/features/catalog/services/driverService';
import type { NormalizedDriver } from '@/types/driver';
import type {
  TableColumn,
  TableAction,
} from '@/components/ui/data-table/DynamicTable';

interface UsersPageProps {
  companyId: string;
}

const UsersPage: React.FC<UsersPageProps> = ({ companyId }) => {
  const { uid } = useAuthStore();

  // State management
  const [drivers, setDrivers] = useState<NormalizedDriver[]>([]);
  const [filteredDrivers, setFilteredDrivers] = useState<NormalizedDriver[]>(
    [],
  );
  const [loading, setLoading] = useState(true);
  const [permissionsLoading, setPermissionsLoading] = useState(true);
  const [permissions, setPermissions] = useState<{
    canEdit?: boolean;
    canView?: boolean;
  }>({});
  const [searchTerm, setSearchTerm] = useState('');

  // UI state
  const [showForm, setShowForm] = useState(false);
  const [showArchiveDialog, setShowArchiveDialog] = useState(false);
  const [editingDriver, setEditingDriver] = useState<NormalizedDriver | null>(
    null,
  );

  // Archive state
  const [archiveData, setArchiveData] = useState<{
    index: number;
    name: string;
  } | null>(null);

  // Form state
  const [formData, setFormData] = useState({
    name: '',
  });

  // Load user permissions
  useEffect(() => {
    const loadPermissions = async () => {
      if (!uid) {
        setPermissionsLoading(false);
        return;
      }

      try {
        setPermissionsLoading(true);
        const [canEdit, canView] = await Promise.all([
          checkPermission(uid, companyId, 'canManageUsers'),
          checkPermission(uid, companyId, 'canManageUsers'),
        ]);

        setPermissions({
          canEdit: canEdit.hasPermission,
          canView: canView.hasPermission,
        });
      } catch (error) {
        console.error('Error loading permissions:', error);
        toast.error('Failed to load user permissions');
      } finally {
        setPermissionsLoading(false);
      }
    };

    loadPermissions();
  }, [uid, companyId]);

  // Load drivers from normalized collection
  useEffect(() => {
    if (!uid || !permissions.canView) return;

    const loadDriversData = async () => {
      try {
        setLoading(true);
        const driversList = await driverService.getDriversByCompany(
          companyId,
          true,
        );
        setDrivers(driversList);
      } catch (error) {
        console.error('Error loading drivers:', error);
        toast.error('Failed to load drivers');
      } finally {
        setLoading(false);
      }
    };

    loadDriversData();
  }, [uid, companyId, permissions]);

  // Filter drivers based on search term
  useEffect(() => {
    let filtered = drivers;

    if (searchTerm) {
      const term = searchTerm.toLowerCase();
      filtered = drivers.filter(
        (driver) =>
          driver.name.toLowerCase().includes(term) ||
          driver.licenseNumber?.toLowerCase().includes(term) ||
          driver.phoneNumber?.includes(term) ||
          driver.email?.toLowerCase().includes(term),
      );
    }

    setFilteredDrivers(filtered);
  }, [drivers, searchTerm]);

  // Add new driver
  const handleAddDriver = async () => {
    if (!uid || !permissions.canEdit) {
      toast.error('You do not have permission to add drivers');
      return;
    }

    if (!formData.name.trim()) {
      toast.error('Driver name is required');
      return;
    }

    try {
      const driverData = {
        companyId,
        name: formData.name.trim(),
        isActive: true,
      };

      await driverService.addDriver(driverData, uid);

      // Reload drivers list
      const updatedDrivers = await driverService.getDriversByCompany(
        companyId,
        true,
      );
      setDrivers(updatedDrivers);

      resetForm();
      toast.success('Driver added successfully');
    } catch (error) {
      console.error('Error adding driver:', error);
      toast.error(
        error instanceof Error ? error.message : 'Failed to add driver',
      );
    }
  };

  // Edit driver
  const handleEditDriver = (driver: NormalizedDriver) => {
    setEditingDriver(driver);
    setFormData({
      name: driver.name,
    });
    setShowForm(true);
  };

  // Update driver
  const handleUpdateDriver = async () => {
    if (!uid || !permissions.canEdit) {
      toast.error('You do not have permission to edit drivers');
      return;
    }

    if (!formData.name.trim() || !editingDriver) {
      toast.error('Driver name is required');
      return;
    }

    try {
      const updatedData = {
        name: formData.name.trim(),
      };

      await driverService.updateDriver(
        editingDriver.id,
        updatedData,
        uid,
      );

      // Reload drivers list
      const updatedDrivers = await driverService.getDriversByCompany(
        companyId,
        true,
      );
      setDrivers(updatedDrivers);

      resetForm();
      toast.success('Driver updated successfully');
    } catch (error) {
      console.error('Error updating driver:', error);
      toast.error(
        error instanceof Error ? error.message : 'Failed to update driver',
      );
    }
  };

  // Delete driver
  const handleDeleteDriver = (driver: NormalizedDriver) => {
    if (!uid || !permissions.canEdit) {
      toast.error('You do not have permission to delete drivers');
      return;
    }

    setArchiveData({ index: 0, name: driver.name });
    setEditingDriver(driver);
    setShowArchiveDialog(true);
  };

  // Confirm delete action
  const confirmDeleteDriver = async () => {
    if (!editingDriver) return;

    try {
      await driverService.deleteDriver(editingDriver.id, uid!);

      // Reload drivers list
      const updatedDrivers = await driverService.getDriversByCompany(
        companyId,
        true,
      );
      setDrivers(updatedDrivers);

      toast.success('Driver deleted successfully');
      setShowArchiveDialog(false);
      setArchiveData(null);
      setEditingDriver(null);
    } catch (error) {
      console.error('Error deleting driver:', error);
      toast.error(
        error instanceof Error ? error.message : 'Failed to delete driver',
      );
    }
  };

  // Cancel delete action
  const cancelDeleteDriver = () => {
    setShowArchiveDialog(false);
    setArchiveData(null);
  };

  // Handle form submission
  const handleSubmit = () => {
    if (editingDriver) {
      handleUpdateDriver();
    } else {
      handleAddDriver();
    }
  };

  // Reset form
  const resetForm = () => {
    setFormData({ name: '' });
    setEditingDriver(null);
    setShowForm(false);
  };

  // Table configuration
  const driverColumns: TableColumn<NormalizedDriver>[] = [
    {
      key: 'name',
      header: 'Driver Name',
      render: (value: string) => <span className="font-medium">{value}</span>,
    },
  ];

  const driverActions: TableAction<NormalizedDriver>[] = [
    createEditAction((driver) => handleEditDriver(driver)),
    {
      type: 'delete',
      icon: <Archive size={18} />,
      onClick: (driver) => handleDeleteDriver(driver),
      className: 'text-gray-600 hover:text-red-900 p-1',
      title: 'Delete Driver',
    },
  ];

  if (permissionsLoading) {
    return (
      <div className="p-3 sm:p-6 text-center">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-primary mx-auto mb-4"></div>
        <h2 className="text-lg font-medium text-gray-900 mb-2">Loading...</h2>
        <p className="text-gray-600">Checking permissions and loading data.</p>
      </div>
    );
  }

  if (!permissions.canView) {
    return (
      <div className="p-3 sm:p-6 text-center">
        <Shield className="mx-auto h-12 w-12 text-gray-400 mb-4" />
        <h2 className="text-lg font-medium text-gray-900 mb-2">
          Access Denied
        </h2>
        <p className="text-gray-600">
          You do not have permission to view drivers.
        </p>
      </div>
    );
  }

  return (
    <div className="p-3 sm:p-6 space-y-5 sm:space-y-6">
      {/* Header */}
      <div className="flex justify-between items-center gap-4 sm:gap-6">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Drivers</h1>
          <p className="text-gray-600">Company drivers from business profile</p>
        </div>

        <div className="flex gap-3">
          {permissions.canEdit && (
            <FormButton
              label="Add Driver"
              onClick={() => setShowForm(true)}
              className="flex items-center gap-2 bg-primary"
            />
          )}
        </div>
      </div>

      {/* Search */}
      <Card className="p-3 sm:p-4">
        <div className="flex items-center gap-4">
          <div className="flex-1 min-w-0 sm:min-w-64">
            <div className="relative">
              <Search
                className="absolute left-3 top-1/2 transform -translate-y-1/2 text-gray-400"
                size={16}
              />
              <FormInput
                type="text"
                placeholder="Search drivers..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="pl-10"
              />
            </div>
          </div>
        </div>
      </Card>

      {/* Drivers Table */}
      <DynamicTable<NormalizedDriver>
        data={filteredDrivers}
        columns={driverColumns}
        keyField="id"
        title={`Drivers (${filteredDrivers.length})`}
        loading={loading}
        emptyMessage="No drivers found. Add your first driver to get started."
        actions={permissions.canEdit ? driverActions : []}
      />

      {/* Driver Form Dialog */}
      <Dialog open={showForm} onOpenChange={setShowForm}>
        <DialogContent className="sm:max-w-[400px]">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <User size={20} />
              {editingDriver ? 'Edit Driver' : 'Add New Driver'}
            </DialogTitle>
          </DialogHeader>

          <div className="space-y-4">
            <FormInput
              label="Driver Name"
              type="text"
              value={formData.name}
              onChange={(e) =>
                setFormData((prev) => ({ ...prev, name: e.target.value }))
              }
              placeholder="e.g., John Doe"
              isMandatory
            />

            <div className="flex gap-3 pt-4">
              <FormButton
                label={editingDriver ? 'Update Driver' : 'Add Driver'}
                onClick={handleSubmit}
                className="bg-primary"
              />

              <FormButton
                label="Cancel"
                onClick={resetForm}
                className="bg-gray-500 hover:bg-gray-600"
              />
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* Archive Confirmation Dialog */}
      <ConfirmationDialog
        isOpen={showArchiveDialog}
        onClose={cancelDeleteDriver}
        onConfirm={confirmDeleteDriver}
        title="Archive Driver"
        message={`Are you sure you want to archive "${archiveData?.name}"? They will be hidden from the active drivers list but can be restored later.`}
        type="archive"
        confirmText="Archive Driver"
      />
    </div>
  );
};

export default UsersPage;
