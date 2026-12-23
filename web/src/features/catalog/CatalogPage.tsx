import React, { useState, useEffect } from 'react';
import { toast } from 'sonner';
import { Edit, Archive, RotateCcw } from 'lucide-react';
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
import FormSelect from '@/components/ui/forms/FormSelect';
import { useAuthStore } from '@/stores/useAuthStore';
import {
  collection,
  updateDoc,
  doc,
  query,
  getDocs,
  orderBy,
  setDoc,
} from 'firebase/firestore';
import { db } from '@/config/firebase';

interface CatalogItem {
  id: string; // normalizedName
  name: string;
  normalizedName: string;
  industries: string[];
  isActive: boolean;
  sortOrder?: number;
}

interface CatalogPageProps {
  catalogCollection: 'vehicleTypes' | 'productTypes' | 'workDescriptions';
  title: string;
}

const industriesOptions = ['Farming', 'Mining', 'General'];

const CatalogPage: React.FC<CatalogPageProps> = ({
  catalogCollection,
  title,
}) => {
  const { uid } = useAuthStore();

  // State
  const [items, setItems] = useState<CatalogItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const [filteredItems, setFilteredItems] = useState<CatalogItem[]>([]);

  const [showForm, setShowForm] = useState(false);
  const [editingItem, setEditingItem] = useState<CatalogItem | null>(null);
  const [formData, setFormData] = useState({
    name: '',
    industries: [] as string[],
    sortOrder: 0,
    isActive: true,
  });

  const [showDeleteDialog, setShowDeleteDialog] = useState(false);
  const [deleteItem, setDeleteItem] = useState<CatalogItem | null>(null);

  // Load catalog items
  const loadItems = async () => {
    try {
      setLoading(true);
      const q = query(
        collection(db, catalogCollection),
        orderBy('sortOrder', 'asc'),
      );
      const snapshot = await getDocs(q);
      const data: CatalogItem[] = snapshot.docs.map((doc) => ({
        id: doc.id,
        ...(doc.data() as Omit<CatalogItem, 'id'>),
      }));
      setItems(data);
      setFilteredItems(data);
    } catch (err) {
      console.error(err);
      toast.error('Failed to load catalog items');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!uid) return;
    loadItems();
  }, [uid]);

  // Search filter
  useEffect(() => {
    if (!searchTerm) {
      setFilteredItems(items);
      return;
    }
    const term = searchTerm.toLowerCase();
    setFilteredItems(
      items.filter((item) => item.name.toLowerCase().includes(term)),
    );
  }, [searchTerm, items]);

  // Add / update item
  const handleSubmit = async () => {
    if (!formData.name.trim() || formData.industries.length === 0) {
      toast.error('Name and industries are required');
      return;
    }

    const normalizedName = formData.name
      .trim()
      .toLowerCase()
      .replace(/\s+/g, '-');

    try {
      if (editingItem) {
        // Update
        const docRef = doc(db, catalogCollection, editingItem.id);
        await updateDoc(docRef, {
          name: formData.name,
          normalizedName,
          industries: formData.industries,
          sortOrder: formData.sortOrder,
          isActive: true,
          updatedAt: new Date(),
          updatedBy: uid,
        });
        toast.success('Catalog item updated');
      } else {
        // Add new
        const docRef = doc(db, catalogCollection, normalizedName); // custom ID
        await setDoc(docRef, {
          name: formData.name,
          normalizedName,
          industries: formData.industries,
          isActive: true,
          sortOrder: formData.sortOrder,
          createdAt: new Date(),
          createdBy: uid,
        });
        toast.success('Catalog item added');
      }
      setShowForm(false);
      setEditingItem(null);
      setFormData({ name: '', industries: [], sortOrder: 0, isActive: true });
      loadItems();
    } catch (err) {
      console.error(err);
      toast.error('Failed to save catalog item');
    }
  };

  // Edit item
  const handleEdit = (item: CatalogItem) => {
    setEditingItem(item);
    setFormData({
      name: item.name,
      industries: item.industries?.[0] ? [item.industries[0]] : [],
      sortOrder: item.sortOrder || 0,
      isActive: true,
    });
    setShowForm(true);
  };

  // Archive item
  const handleArchive = (item: CatalogItem) => {
    setDeleteItem(item);
    setShowDeleteDialog(true);
  };

  const confirmArchive = async () => {
    if (!deleteItem) return;
    try {
      const docRef = doc(db, catalogCollection, deleteItem.id);
      await updateDoc(docRef, {
        isActive: false,
        updatedAt: new Date(),
        updatedBy: uid,
      });
      toast.success('Item archived');
      setShowDeleteDialog(false);
      setDeleteItem(null);
      loadItems();
    } catch (err) {
      console.error(err);
      toast.error('Failed to archive item');
    }
  };

  const cancelArchive = () => {
    setShowDeleteDialog(false);
    setDeleteItem(null);
  };

  const handleRestore = async (item: CatalogItem) => {
    try {
      const docRef = doc(db, catalogCollection, item.id);
      await updateDoc(docRef, {
        isActive: true,
        updatedAt: new Date(),
        updatedBy: uid,
      });
      toast.success('Item restored');
      loadItems();
    } catch (err) {
      console.error(err);
      toast.error('Failed to restore item');
    }
  };

  return (
    <div className="p-6 space-y-6">
      {/* Header */}
      <div className="flex justify-between items-center">
        <h1 className="text-2xl font-bold">{title}</h1>
        <FormButton label="Add Item" onClick={() => setShowForm(true)} />
      </div>

      {/* Search */}
      <Card className="p-4">
        <FormInput
          type="text"
          placeholder={`Search ${title}...`}
          value={searchTerm}
          onChange={(e) => setSearchTerm(e.target.value)}
        />
      </Card>

      {/* Table */}
      <Card className="overflow-x-auto">
        <table className="w-full">
          <thead className="bg-primary text-white">
            <tr>
              <th className="px-6 py-2 text-left">Name</th>
              <th className="px-6 py-2 text-left">Industries</th>
              <th className="px-6 py-2 text-left">Status</th>
              <th className="px-6 py-2 text-right">Actions</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr>
                <td colSpan={4} className="text-center py-4">
                  Loading...
                </td>
              </tr>
            ) : filteredItems.length === 0 ? (
              <tr>
                <td colSpan={4} className="text-center py-4">
                  No items found
                </td>
              </tr>
            ) : (
              filteredItems.map((item) => (
                <tr key={item.id} className="hover:bg-gray-50">
                  <td className="px-6 py-2">{item.name}</td>
                  <td className="px-6 py-2">{item.industries.join(', ')}</td>
                  <td className="px-6 py-2">
                    <span
                      className={`inline-flex items-center px-2 py-1 rounded-full text-xs font-medium ${
                        item.isActive
                          ? 'bg-green-100 text-green-700'
                          : 'bg-yellow-100 text-yellow-700'
                      }`}
                    >
                      {item.isActive ? 'Active' : 'Archived'}
                    </span>
                  </td>
                  <td className="px-6 py-2 text-right flex justify-end gap-2">
                    <button onClick={() => handleEdit(item)} title="Edit">
                      <Edit size={18} />
                    </button>
                    {item.isActive ? (
                      <button
                        onClick={() => handleArchive(item)}
                        title="Archive"
                      >
                        <Archive size={18} />
                      </button>
                    ) : (
                      <button
                        onClick={() => handleRestore(item)}
                        title="Restore"
                      >
                        <RotateCcw size={18} />
                      </button>
                    )}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </Card>

      {/* Form Dialog */}
      <Dialog open={showForm} onOpenChange={setShowForm}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{editingItem ? 'Edit Item' : 'Add Item'}</DialogTitle>
          </DialogHeader>

          <div className="space-y-4">
            <FormInput
              label="Name"
              value={formData.name}
              onChange={(e) =>
                setFormData({ ...formData, name: e.target.value })
              }
              placeholder="Item name"
              isMandatory
              type={'text'}
            />

            <FormSelect
              label="Industries"
              name="industries"
              options={industriesOptions}
              value={formData.industries[0] || ''}
              placeholder="Select an industry"
              isMandatory
              onChange={(val) =>
                setFormData((prev) => ({
                  ...prev,
                  industries: val ? [val] : [],
                }))
              }
            />

            <div className="flex gap-3 pt-4">
              <FormButton
                label={editingItem ? 'Update' : 'Add'}
                onClick={handleSubmit}
              />
              <FormButton
                label="Cancel"
                onClick={() => {
                  setShowForm(false);
                  setEditingItem(null);
                  setFormData({
                    name: '',
                    industries: [],
                    sortOrder: 0,
                    isActive: true,
                  });
                }}
                className="bg-gray-500 hover:bg-gray-600"
              />
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* Archive Confirmation */}
      <ConfirmationDialog
        isOpen={showDeleteDialog}
        onClose={cancelArchive}
        onConfirm={confirmArchive}
        title="Archive Item"
        message={`Are you sure you want to archive "${deleteItem?.name}"?`}
        type="archive"
        confirmText="Archive"
      />
    </div>
  );
};

export default CatalogPage;
